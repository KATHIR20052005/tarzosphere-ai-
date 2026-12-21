# Contributing & Git Commit Conventions

TarzoSphere follows the [Conventional Commits](https://www.conventionalcommits.org/) specification so every commit clearly reflects the exact change made.

## Rules

- Never reuse the same generic commit message across unrelated changes.
- Never use placeholder messages such as `chore: initialize ShopEase project configuration and core assets` for subsequent commits.
- Keep commits focused and avoid creating unnecessary empty or duplicate commits.
- Write subjects in the imperative mood, lowercase after the colon, without a trailing period.

## Format

```text
<type>: <short, specific description of the change>
```

Optional scope when helpful:

```text
<type>(<scope>): <short, specific description>
```

## Allowed Types

| Type | When to use |
| --- | --- |
| `feat` | A new user-facing feature or capability |
| `fix` | A bug fix or reliability improvement |
| `style` | Visual, CSS, layout, or formatting changes |
| `refactor` | Code restructuring without changing behavior |
| `docs` | Documentation updates (`README.md`, guides, comments) |
| `chore` | Tooling, dependencies, environment, or build configuration |
| `perf` | Performance improvements |
| `test` | Adding or updating tests |

## Examples

- `feat: add AI shopping assistant`
- `feat: integrate Gemini API`
- `feat: implement smart product search`
- `feat: add product recommendation engine`
- `feat: add side-by-side product comparison modal`
- `feat: add checkout payment options (COD, UPI, card, net banking)`
- `fix: resolve authentication issue`
- `fix: handle Gemini 429 rate limits with model fallback`
- `fix: improve product loading`
- `style: redesign product cards`
- `docs: update project README`
- `chore: configure backend environment`
