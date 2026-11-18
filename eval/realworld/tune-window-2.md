# Public code, tuning window, with the candidate rules

18 November 2026. The same 63 pull requests as [tune-window-1.md](tune-window-1.md), merged before 1 May 2026, re-run with B1 and eight rules: the four version 1 rules as corrected on 17 November, plus SW-MAIN-THREAD, SW-TASK-LIFETIME, SW-SWIFTUI-OWNERSHIP and ERR-SWALLOWED. Model `claude-sonnet-5-5`, effort medium, at merged heads, truncated at 40 files or 300,000 characters. Labelled by one AI reviewer, unblinded, after reading the code at each commit. These pull requests stay in the tuning window.

Files: `openedx__openedx-app-ios/tune-B1-merged-before-2026-05-01-eight-rules.json` and the Bluesky equivalent.

| Codebase | Pull requests | Reviewed | Findings in changed code |
|---|---|---|---|
| Open edX iOS | 33 | 33 | 5 |
| Bluesky | 30 | 30 | 0 |

## The five findings

| Pull request | Rule | Where | Label | Why |
|---|---|---|---|---|
| #558 | SW-RETAIN-CYCLE | `OpenEdX/View/MainScreenViewModel.swift:65` | true | A Combine sink stored in the view model's cancellables uses `self` strongly. The same finding as round 1 |
| #653 | SW-SWIFTUI-OWNERSHIP | `Core/Core/View/Base/VideoDownloadQualityView.swift:47` | plausible | The view creates its `@Observable` model in `init` and keeps it in a plain property, so a parent rebuild resets the user's selection. No written clause covered this; clause 5 now does |
| #653 | SW-SWIFTUI-OWNERSHIP | `Core/Core/View/Base/BackNavigationButton.swift:67` | plausible | The same shape: a view model created inline in a plain `var`, its items loaded in `onAppear` |
| #626 | SW-SWIFTUI-OWNERSHIP | `Course/Course/Presentation/Progress/CourseProgressScreenView.swift:20` | false | `@StateObject` set from an injected view model, with the parent out of view. The rule said to report this only when the parent is shown to own the model; clause 4 now says so more strongly, with a look-alike case |
| #577 | ERR-SWALLOWED | `Downloads/Downloads/Presentation/AppDownloadsViewModel.swift:499` | plausible | `try? await downloadManager.cancelDownloading(task:)`: a failed cancel is dropped and the flow goes on as if the download stopped. A cancel is a user action, but the rule's list does not name it |

## What it shows

- **Yield on public code stays low.** 5 findings in 63 pull requests, against 1 with the version 1 rules alone. Bluesky gives nothing to any rule: it uses React Query for data and no purchase or storage code these rules target.
- **Precision is weaker here than on the private apps:** 1 true, 3 plausible, 1 false. Two plausible findings and the false one came from SW-SWIFTUI-OWNERSHIP, and both led to changes to the rule (commit "SW-SWIFTUI-OWNERSHIP: models in plain properties, and clause 4 narrowed").
- **The private round** (`results/realworld-summary.md`) found far more. Those apps have more persistence and threading code per commit. The difference is a reason to publish yield per codebase, not as one number.
