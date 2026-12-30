# Changelog

## [0.5.2]

- `mode` is optional on `exit`, `ask` and `submit`: the session's own mode thing is used, so a guessed id can never
  waste a person's approval; `submit` without any mode is refused before it parks, naming the fix.
- The tools' descriptions say where `mode` comes from; `save` drops its unused `mode` parameter.

## [0.5.1]

- Custom answers: a written answer is no longer refused for leaving the question's choices (the choices are
  suggestions; the tool always said a person may write their own).

## [0.5.0]

- The composer button is a real switch on the session's plan mode (its mode thing), shown on new-session screens too
  (a pending mark turns it on the moment the session exists); no prompt text is inserted anymore.
- Lock (on) / open-padlock (off) icons.

## [0.4.0]

- Style B for both request forms: a semantic color bar, semantic buttons with icons, rendered Markdown.
- A lightweight Markdown renderer for plans (headings, code, lists, quotes, inline marks).
- The plan's full text in a side pane ("View full text"), reading the request itself.
- `enter` reuses the session's mode thing instead of making another.

## [0.3.1]

- Plan-mode instructions: a finished task's final reply ends with a Mermaid flowchart or sequence diagram.

## [0.3.0]

- Place defaults (`qiyc.plan-mode.defaults`): an Admin turns plan mode on for every session below a place.
- `save` tool: exports a plan's markdown into the session's working folder (`plans/<name>.md`).

## [0.2.0]

- `ask` tool: 1-5 planning questions with optional choices, parked until the person answers.
- Plan review history on the mode (the view lists each plan's reviews).
- Composer footer button that starts plan mode.
- Instructions for interrupted asks/submits: check progress read-only, raise again.

## [0.1.0]

- Read-only gate on write/edit/bash and the run/type terminal tools, while a session holds an active mode.
- `enter`, `exit`, `submit` tools; plan approval (approve / request changes / cancel) parked under its call.
- Mode kind and view, approval form, Chinese and English texts.
