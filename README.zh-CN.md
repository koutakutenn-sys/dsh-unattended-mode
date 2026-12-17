# dsh-unattended-mode

[English](README.md) | 简体中文 | [繁體中文（香港）](README.zh-HK.md)

DeepSeek Harness 插件：为启用了官方 **Auto review / 自动审查** 的会话提供「无人值守」开关。

## 功能

- 仅在当前会话的官方权限预设是「自动审查（Auto review）」时，在输入栏的自动审查控件旁显示「无人值守」按钮（`conversation.input.left` 插槽）。
- 点击按钮开启：把当前会话的审批策略从 `ask` 改为 `never`。之后 Auto Review 的拒绝不会再弹出人工审批，立即返回 `AUTO_REVIEW_DENIED`。
- 开启后在下一次模型步骤注入一条上下文消息，包含：
  - 明确标注「无人值守模式：已开启 / ENABLED」；
  - 当前审批策略为 `never` 与 `AUTO_REVIEW_DENIED` 的说明；
  - 用户可编辑的 Prompt 内容。
- 关闭时恢复 `ask` 策略，并注入「无人值守模式：已关闭 / DISABLED」状态，告知模型之前的无人值守 Prompt 不再适用。
- 如果用户在开启期间从官方控件切离 Auto review，或把审批策略改回 `ask`，插件会自动结束无人值守模式并注入关闭状态，避免按钮状态与实际审批策略不一致。
- 点击按钮旁的铅笔图标可以编辑并保存 Prompt；内容保存在当前 profile 的插件配置 `dsh-unattended-mode.prompt`（最长 20000 字符），修改即时生效，无需重载插件。
- 也支持命令：`/unattended-mode on`、`/unattended-mode off`、`/unattended-mode status`。

## 安装

在 DSH 的 Plugins 页面选择 **Add plugin**，添加本地插件目录（仓库根目录，或你克隆后的本地绝对路径）：

```text
./dsh-unattended-mode
```

该 bundle 的 `engines.dsh` 为 `^0.3.0-rc.3`，适用于当前运行的 DSH 0.3.0-rc.3。

## 行为与边界

- 只改变当前会话的 `approval/policy`；不改全局默认策略，不改其他会话。
- Auto review 的审核逻辑、拒绝文案与 `AUTO_REVIEW_DENIED` 错误码仍由官方 `@deepseek-ai/dsh-experimental-auto-review` 实现；本插件只把官方 `never` 分支需要的审批策略和 override 打开。
- 插件注入的消息来源是 `source.kind = "unattended-mode"`，因此不会被 Auto Review 误当成新的用户授权；即使用户 Prompt 里写了额外授权，审核仍按官方规则运行。
- 注入通过官方 `agent.inject()` 进入下一次模型步骤（空闲时是下一轮）；不会主动唤醒空闲会话。
- 关闭无人值守模式时，只要当前仍是 Auto review，就恢复官方常规的 `ask` 策略；即使开启前的有效默认策略已经是 `never`，关闭也会恢复 `ask`。
- 如果插件被卸载或热重载，活动中的会话会执行一次 `/unattended-mode off` 并恢复策略。会话 Agent 被销毁（关闭会话或重启应用）时，也会把 `ask` 写回日志并结束无人值守模式，避免已休眠的会话留在 `never`；因此无人值守模式只在当前活动会话期间保持开启，不跨应用重启保留。

## 开发

```sh
pnpm install
pnpm test
pnpm run check
```

Host 入口为 `index.js`，浏览器模块为 `client.js`，无构建步骤。

## License

[MIT](./LICENSE) © 2026 KouTakutenn
