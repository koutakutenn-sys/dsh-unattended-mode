# dsh-unattended-mode

English | [简体中文](README.zh-CN.md) | [繁體中文（香港）](README.zh-HK.md)

A DeepSeek Harness plugin that adds an **Unattended** switch for sessions using the official **Auto review** permission preset.

## Features

- Shows an **Unattended** button beside the official Auto review control in the composer (`conversation.input.left` slot) only when the current session uses the official **Auto review** permission preset.
- Clicking the button enables unattended mode: the current session approval policy changes from `ask` to `never`. Auto review denials no longer prompt for manual approval and instead return `AUTO_REVIEW_DENIED` immediately.
- After enabling, the plugin injects one context message on the next model step containing:
  - an explicit **Unattended mode: ENABLED** status;
  - a note that the approval policy is `never` and denials return `AUTO_REVIEW_DENIED`;
  - the user-editable prompt.
- Turning the mode off restores the normal `ask` policy and injects an **Unattended mode: DISABLED** status, telling the model that the previous unattended prompt no longer applies.
- If the user switches away from Auto review through the official controls while unattended mode is active, or changes the approval policy back to `ask`, the plugin ends unattended mode automatically and injects the disabled status so the button never disagrees with the actual approval policy.
- The pencil button beside the toggle edits and saves the prompt. It is stored in the current profile plugin setting `dsh-unattended-mode.prompt` (up to 20,000 characters); changes take effect immediately without reloading the plugin.
- Slash commands are also available: `/unattended-mode on`, `/unattended-mode off`, and `/unattended-mode status`.

## Installation

In DSH, open the Plugins page, choose **Add plugin**, and add this local plugin directory (the repository root, or the absolute path where you cloned it):

```text
./dsh-unattended-mode
```

The bundle declares `engines.dsh` as `^0.3.0-rc.3` and targets the running DSH 0.3.0-rc.3.

## Behavior and boundaries

- Only the current session `approval/policy` is changed; the global default policy and other sessions are untouched.
- The Auto review logic, denial text, and `AUTO_REVIEW_DENIED` error code are still implemented by the official `@deepseek-ai/dsh-experimental-auto-review` package. This plugin only enables the approval policy and durable override required by the official `never` branch.
- Injected messages use `source.kind = "unattended-mode"`, so Auto review does not mistake them for new user authorization. Even if the configured prompt contains extra authorization language, review still follows the official rules.
- Injection goes through the official `agent.inject()` API and enters the next model step (or the next turn when the session is idle); it does not wake an idle session.
- Turning unattended mode off restores official Auto review normal `ask` policy whenever Auto review is still selected. Even if the effective default before enabling was already `never`, turning the mode off restores `ask`.
- Unloading or hot-reloading the plugin runs `/unattended-mode off` for active sessions and restores their policy. When a session agent is disposed (on session close or app restart), the plugin writes `ask` back to the log and ends unattended mode so dormant sessions cannot remain at `never`. Unattended mode is therefore active only for the lifetime of the current live session and does not persist across app restarts.

## Development

```sh
pnpm install
pnpm test
pnpm run check
```

The Host entry point is `index.js` and the browser module is `client.js`; there is no build step.

## License

[MIT](./LICENSE) © 2026 KouTakutenn
