## Purpose

Shows a Claude Code session in the herdr workbench as a native conversation view, with the
session's prompts and images drawn as herdr-app elements.

## ADDED Requirements

### Requirement: Headless session
The chat view SHALL start its Claude Code session with `--print`, stream-json input and
stream-json output, on the machine the tab's space belongs to. The view SHALL be the only
reader of the session's output and the only writer of its input.

#### Scenario: A new chat
- **WHEN** a person opens a chat in a tab whose space belongs to another machine
- **THEN** the session runs on that machine and its working folder is the space's folder

### Requirement: Conversation
The chat view SHALL show each user message and each assistant message as its own bubble,
in the order the session emits them, and SHALL send the text of its input field to the
session as one user message.

#### Scenario: Sending a message
- **WHEN** the person types a message and presses Enter
- **THEN** the message appears as a user bubble and reaches the session as a stream-json user message

#### Scenario: A streamed answer
- **WHEN** the session emits an assistant message in parts
- **THEN** one bubble grows with each part

### Requirement: Tool calls
The chat view SHALL show each tool call of the session as an entry with the tool's name,
collapsed by default, that expands to the call's input and result.

#### Scenario: A file edit
- **WHEN** the session edits a file
- **THEN** a collapsed entry names the tool and the file, and expanding it shows the change

### Requirement: Permission prompts
The chat view SHALL answer the session's permission prompts itself, showing each one as
controls to allow or deny, and SHALL mark the session as waiting for input until the
person answers.

#### Scenario: A prompt while the view is hidden
- **WHEN** the session asks for permission while another tab is shown
- **THEN** the agent counts as waiting for input in every list of agents, and the answer given later in the view reaches the session

### Requirement: Inline images
The chat view SHALL show an image that a message references or a tool reads inline in the
conversation, also when the file is on another machine.

#### Scenario: A screenshot on a remote machine
- **WHEN** a session on another machine writes a PNG and names its path in a message
- **THEN** the image appears in the message's bubble without the person copying the file

### Requirement: Terminal sessions remain
Opening a chat view SHALL leave Claude Code sessions in terminals unchanged.

#### Scenario: Both kinds side by side
- **WHEN** one tab runs Claude Code in a terminal and another runs a chat view
- **THEN** both are listed as agents with their states
