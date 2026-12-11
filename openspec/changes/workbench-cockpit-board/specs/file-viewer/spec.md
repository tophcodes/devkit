## Purpose

Opens a file that a terminal shows, from this machine or another one, in the place that
fits its type: a herdr-app popup for images, Markdown and text, the system viewer for the rest.

## ADDED Requirements

### Requirement: Any terminal, any machine
A Ctrl-click on a file path in a terminal SHALL open the file, whether the terminal runs
on the window's machine or on another one. A remote file SHALL be copied to the window's
machine first.

#### Scenario: A local path
- **WHEN** the person Ctrl-clicks a PNG path in a terminal on the window's machine
- **THEN** the image opens in a popup

#### Scenario: A remote path
- **WHEN** the person Ctrl-clicks a PNG path in a terminal on another machine
- **THEN** the file is copied and the image opens in a popup

### Requirement: Images in a popup
An image file SHALL open in a herdr-app popup that Escape closes.

#### Scenario: A screenshot
- **WHEN** the clicked file is a PNG, JPEG, GIF, WebP or SVG
- **THEN** a popup shows it scaled to fit

### Requirement: Markdown in a popup
A Markdown file SHALL open rendered in a herdr-app popup. Images it references by a
relative path SHALL be resolved against the file's folder, copied like the file itself
and shown in place.

#### Scenario: A README with a diagram
- **WHEN** the clicked `README.md` on another machine contains `![arch](docs/arch.svg)`
- **THEN** the popup shows the rendered text with the diagram in place

### Requirement: Text in a popup
A text file of at most 1 MiB SHALL open read-only in a herdr-app popup, with syntax colours
for the language its extension names. A file counts as text when its extension or name is
on the viewer's list of text types and its first KiB holds no NUL byte.

#### Scenario: A source file
- **WHEN** the clicked file is `src/main.rs` on another machine
- **THEN** a popup shows its text read-only with Rust syntax colours, and Escape closes it

#### Scenario: A binary file with a text extension
- **WHEN** the clicked file ends in `.txt` and its first KiB holds a NUL byte
- **THEN** it opens in the system viewer

### Requirement: Everything else in the system viewer
A file of any other type, and a binary file, SHALL open in the system viewer of the window's
machine.

#### Scenario: A PDF on macOS
- **WHEN** the person clicks a PDF path in a window on macOS
- **THEN** the PDF opens in the system's default PDF viewer

### Requirement: Size limit
A remote file larger than herdr-core can copy SHALL not be copied, and a notification
SHALL name its size and the limit.

#### Scenario: A large file
- **WHEN** the clicked remote file has 20 MiB
- **THEN** a notification names 20 MiB and the limit, and nothing opens
