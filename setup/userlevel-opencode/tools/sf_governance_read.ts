import { tool } from "@opencode-ai/plugin";
import { daemon } from "./lib/thin-client";

export default tool({
  description:
    "分块读取当前 WI 已登记的非删除候选、implementation_baseline.json 或已核实的正式模块契约的原始 UTF-8。首块 offset=0。后续保持同一 version，用 next_offset 作为下一块 offset，直到 eof=true。不得将单块、截断 read、Gate 回显或历史副本当作完整原件。版本漂移或拒绝即停止，不改用 shell。只证明原始字节，不批准 Candidate、不证明语义正确。",
  args: {
    work_item_id: tool.schema.string(),
    artifact: tool.schema
      .string()
      .describe(
        "WI 内已登记的 candidates/... 相对路径或 implementation_baseline.json。正式模块契约仅限当前活动 WI 唯一登记替换且与正式清单核实一致的 .specforge/project/modules/<MODULE_CODE>/contracts.json。不得试探其他路径。",
      ),
    offset: tool.schema.number().optional(),
    version: tool.schema.string().optional(),
  },
  async execute(args, context) {
    return JSON.stringify(
      await daemon.invokeTool("sf_governance_read", args, {
        callID: Reflect.get(context, "callID"),
        sessionID: context.sessionID,
        agent: context.agent,
        directory: context.directory,
        worktree: context.worktree,
      }),
    );
  },
});
