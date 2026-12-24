## Summary

<!-- What does this change and why? -->

## Type of change

- [ ] Bug fix
- [ ] New tool or provider capability
- [ ] Documentation
- [ ] Build, CI or tooling

## Verification

- [ ] `npm run typecheck`, `npm run lint` and `npm run format:check` pass
- [ ] `npm test` passes, with a test for the change
- [ ] `npm run build` passes
- [ ] Manually exercised the affected tools (describe how below)

<!-- How did you verify this? Include tool calls or output, with credentials redacted. -->

## Checklist

- [ ] MCP tools depend only on the `DouyinProvider` interface, not on HTTP or browser details
- [ ] No credentials, tokens or cookies are returned in tool output, logs or errors
- [ ] Capabilities that need an ungranted Douyin permission are reported as unavailable rather than failing silently
- [ ] `README.md`, `docs/`, `.env.example` and `CHANGELOG.md` updated if tools, configuration or provider behaviour changed
- [ ] No reverse-engineered private endpoints, request signing or anti-bot bypasses; unofficial access stays opt-in
- [ ] I have the right to contribute this code, and it is offered under the MIT License
