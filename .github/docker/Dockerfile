# use the official Bun image
# see all versions at https://hub.docker.com/r/oven/bun/tags
FROM oven/bun:1 AS base
WORKDIR /usr/src/app

# --- build stage: SPA bundle + bundled server ---
FROM base AS build
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
# dist-client/ (vite) + dist-server/index.js (bun build). The server bundle
# inlines every dependency but slidesk and emits the native resvg addon beside it, so the
# release image needs neither the sources nor node_modules, slidesk aside.
RUN bun run build

# --- release image: built artifacts only ---
FROM base AS release
ENV NODE_ENV=production

COPY --from=build /usr/src/app/dist-server ./dist-server
COPY --from=build /usr/src/app/dist-client ./dist-client
# slidesk/render starts its own file as the process building a talk: it stays
# outside of the server bundle, with its one external dependency, QuickJS
# (@jitl/: its .wasm and their types), which runs the components of a talk
COPY --from=build /usr/src/app/node_modules/slidesk ./node_modules/slidesk
COPY --from=build /usr/src/app/node_modules/quickjs-emscripten-core ./node_modules/quickjs-emscripten-core
COPY --from=build /usr/src/app/node_modules/@jitl ./node_modules/@jitl
COPY public ./public

# app dir (content folders); owned by bun so the app can write to the content
# folders and create/migrate the sqlite db (see src/database/migrations) at runtime
COPY --from=build --chown=bun:bun /usr/src/app/app ./app

# fonts for resvg SVG-to-PNG text rendering (OG images)
RUN apt-get update && apt-get install --no-install-recommends -y fonts-dejavu-core fontconfig && rm -rf /var/lib/apt/lists/* && fc-cache -f

# run the built server (web/API + /mcp on the same port)
USER bun
EXPOSE 3000/tcp
ENTRYPOINT ["bun", "dist-server/index.js"]
