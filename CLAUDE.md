@AGENTS.md

## Ghi chú riêng cho Claude Code
- Tự quyết định có dùng subagent hay không; nếu dùng, mỗi kết quả phải kèm `file:dòng` hoặc
  lệnh + output, và báo rõ phần nào do subagent làm.
- Giữ chế độ hỏi trước khi cài plugin, MCP server hoặc skill mới; không tự đổi `.claude/settings.json`.
- Không dùng skill/tool có khả năng ký hoặc gửi giao dịch (wallet, signer, broadcast) ngoài
  các runner Anvil trong `script/local`.
- Lệnh build/test dài: chạy nền, kiểm RAM (`free -m`) trước; ghi log vào `~/liqsentry-clean-checks/`.
