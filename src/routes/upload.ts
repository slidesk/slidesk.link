import { rm } from "node:fs/promises";
import { Elysia, t } from "elysia";
import { telegram } from "../api/telegram";
import addHostedPresentation from "../database/hostedPresentation/add";
import countByUser from "../database/hostedPresentation/countByUser";
import checkToken from "../database/user/checkToken";
import { untar } from "../services/untar";

const upload = new Elysia({
  prefix: "/upload",
  serve: { maxRequestBodySize: 100 * 1024 * 1024 },
}).post(
  "/",
  async ({ body, headers }) => {
    if (!headers["x-slidesk"]) return "err: No token found";
    const user = await checkToken(headers["x-slidesk"]);
    if (!user) return "err: No user found";
    const count = await countByUser(user.id);
    if (count >= 5) return "err: Too many presentations, wait 72h";
    const uuid = Bun.randomUUIDv7();
    const dir = `${process.cwd()}/app/presentations/${uuid}`;
    try {
      await untar(body.file, dir);
    } catch (error) {
      console.error("extract failed:", error);
      // a refused archive leaves nothing behind, and takes no slot of the user
      await rm(dir, { recursive: true, force: true });
      return new Response("err: Invalid archive", { status: 400 });
    }
    await addHostedPresentation(uuid, user.id, body.token ?? null);
    await telegram(
      JSON.stringify({
        action: "host",
        user: user.slug,
      }),
    );
    return uuid;
  },
  {
    body: t.Object({
      file: t.File(),
      // sent by CLIs that protect the speaker view; see hostedPresentation/canDrive
      token: t.Optional(t.String({ minLength: 16, maxLength: 128 })),
    }),
  },
);
export default upload;
