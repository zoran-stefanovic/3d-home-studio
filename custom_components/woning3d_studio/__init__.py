"""Private 3D model and layout for a Home Assistant sidebar panel."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from uuid import uuid4

from aiohttp import web
from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import (
    KEY_HASS_USER,
    HomeAssistantView,
    StaticPathConfig,
)
from homeassistant.helpers.storage import Store

from .validation import MAX_LAYOUT, MAX_MODEL, require, validate, validate_model

DOMAIN = "woning3d_studio"
CARD = "/woning3d-studio-files/card.js?v=0.2.0"
TITLE = "3D Home Studio"
PANEL = "woning3d-studio"
API = "/api/woning3d_studio"


class Studio:
    def __init__(self, hass):
        self.hass = hass
        self.enabled = False
        self.share = False
        self.lock = asyncio.Lock()
        self.store = Store(hass, 1, DOMAIN, private=True, atomic_writes=True)
        self.folder = Path(hass.config.path(DOMAIN))
        self.current = {}

    def model(self, key):
        return self.folder / (key + ".glb")

    def access(self, request, write=False):
        if not self.enabled:
            raise web.HTTPNotFound
        admin = request[KEY_HASS_USER].is_admin
        if not admin and (write or not self.share):
            raise web.HTTPForbidden
        return admin

    def write_model(self, key, blob):
        validate_model(blob)
        self.folder.mkdir(parents=True, exist_ok=True)
        path = self.model(key)
        try:
            path.write_bytes(blob)
            path.chmod(0o600)
        except OSError:
            path.unlink(missing_ok=True)
            raise

    async def discard(self, key):
        if key:
            await self.hass.async_add_executor_job(self.model(key).unlink, True)

    async def save(self, data, blob, request):
        async with self.lock:
            self.access(request, True)
            if data["revision"] != self.current.get("revision", 0):
                raise web.HTTPConflict(
                    text="The layout has changed elsewhere. Reload the page."
                )
            old = self.current.get("model")
            key = old
            if blob is not None:
                key = uuid4().hex
                await self.hass.async_add_executor_job(self.write_model, key, blob)
            require(key)
            data["revision"] += 1
            updated = {**data, "model": key}
            try:
                await self.store.async_save(updated)
            except Exception:
                if key != old:
                    await self.discard(key)
                raise
            self.current = updated
            self.hass.bus.async_fire("woning3d_studio_saved")
            if key != old:
                await self.discard(old)
            return self.current


class ProjectView(HomeAssistantView):
    url = API + "/project"
    name = "api:woning3d_studio:project"
    requires_auth = True

    def __init__(self, studio):
        self.studio = studio

    async def get(self, request):
        admin = self.studio.access(request)
        return web.json_response(
            {"admin": admin, "project": self.studio.current},
            headers={"Cache-Control": "no-store"},
        )

    async def post(self, request):
        self.studio.access(request, True)
        if request.content_type != "multipart/form-data":
            raise web.HTTPBadRequest
        parts = {}
        try:
            reader = await request.multipart()
            async for part in reader:
                require(part.name in ("layout", "model") and part.name not in parts)
                maximum = MAX_MODEL if part.name == "model" else MAX_LAYOUT
                buf = parts[part.name] = bytearray()
                while chunk := await part.read_chunk(1024 * 128):
                    if len(buf) + len(chunk) > maximum:
                        raise web.HTTPRequestEntityTooLarge(
                            max_size=maximum, actual_size=len(buf) + len(chunk)
                        )
                    buf.extend(chunk)
            data = await self.studio.hass.async_add_executor_job(
                lambda: validate(json.loads(parts["layout"]))
            )
            project = await self.studio.save(data, parts.get("model"), request)
        except (
            ValueError,
            KeyError,
            TypeError,
            AttributeError,
            RecursionError,
            OverflowError,
        ) as err:
            raise web.HTTPBadRequest(
                text="Check the GLB file, rooms and placements."
            ) from err
        return web.json_response(project)


class ModelView(HomeAssistantView):
    url = API + "/model/{key}"
    name = "api:woning3d_studio:model"
    requires_auth = True

    def __init__(self, studio):
        self.studio = studio

    async def get(self, request, key):
        self.studio.access(request)
        if self.studio.current.get("model") != key:
            raise web.HTTPNotFound
        return web.FileResponse(
            self.studio.model(key),
            headers={
                "Content-Type": "model/gltf-binary",
                "Cache-Control": "private, no-store",
            },
        )


async def async_setup(hass, config):
    studio = hass.data[DOMAIN] = Studio(hass)
    path = Path(__file__).parent / "static"
    await hass.http.async_register_static_paths(
        [StaticPathConfig("/woning3d-studio-files", str(path), False)]
    )
    hass.http.register_view(ProjectView(studio))
    hass.http.register_view(ModelView(studio))
    return True


async def async_setup_entry(hass, entry):
    studio = hass.data[DOMAIN]
    studio.current = await studio.store.async_load() or {}
    studio.share = entry.data.get("share", False)
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL,
        webcomponent_name="woning3d-studio",
        sidebar_title=TITLE,
        sidebar_icon="mdi:floor-plan",
        module_url="/woning3d-studio-files/studio.js?v=0.2.0",
        embed_iframe=False,
        require_admin=not studio.share,
    )
    frontend.add_extra_js_url(hass, CARD)
    studio.enabled = True
    return True


async def async_unload_entry(hass, entry):
    hass.data[DOMAIN].enabled = False
    frontend.remove_extra_js_url(hass, CARD)
    frontend.async_remove_panel(hass, PANEL)
    return True


async def async_remove_entry(hass, entry):
    studio = hass.data[DOMAIN]
    async with studio.lock:
        await studio.discard(studio.current.get("model"))
        await studio.store.async_remove()
        studio.current = {}
