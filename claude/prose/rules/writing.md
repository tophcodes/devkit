# Writing for other readers

Applies to prose written for other people: docs, ADRs, READMEs, papers, PR and
issue bodies, commit bodies, code comments. Chat replies are exempt.

The aim is a text that reads as if a careful colleague had written it and read
it through once more. A sentence can pass every check and still be one that no
person would say. When a rule below makes a sentence worse, break the rule.

## How to write

1. **Say it as you would to a colleague at a whiteboard.** Ordinary words, whole
   sentences. If you would not say a sentence aloud, rewrite it.
2. **Let people act.** "We" is the writer and the reader: "we call this a place",
   "we need a second condition". "You" is the reader who does something. A
   program, a cron job or a server can act too. A model, a page, a definition or
   a rule does not ask, speak, notice, forget or refuse. "The lemma shows" and
   "the table lists" are fine.
3. **Problem or example first, then the term.** Explain a term before you use
   it, in a sentence of its own, and
   keep the same term afterwards. This goes for captions too: many readers start there.
4. **Start with what the reader knows, end with what is new.**
5. **Put the action in the verb,** and the verb close to its subject. Prefer the
   literal verb to a picture.
6. **Give numbers or bounds** where the reader needs them: "every five minutes",
   "at most three retries".
7. **Cut sentences that only announce, sum up or sound clever.** A paragraph may
   end without a punch line.
8. **Contrast only what the reader could confuse.** "The definition uses places,
   not points" helps a reader who expects points. "It is not just a cache, it is
   a promise" helps nobody.
9. **Write "is not a", never "is no".** The same goes for other word-for-word
   German: read the sentence as an English speaker would.
10. **Do not squeeze.** Repeat the noun when "one", "none", "it" or "both" points
    to another clause, and leave no word out that the reader has to supply:
    "whether a crease opens or stays folded", where "opens or stays" makes the
    reader ask "stays what?". Split a sentence that carries two ideas.
11. **Do not chop either.** Several short claims in a row read like a list of
    slogans. Join the ones that belong together with "because", "so" or "but".
12. **No em dash,** and in German no Gedankenstrich.

Read the finished text sentence by sentence. Where you stumble or have to read
twice, rewrite the sentence. Never change what a definition, a claim or a number
says for the sake of style; report the unclear one.

## Before and after

| Before | After |
|---|---|
| Whether paper lies on paper and where two faces meet are questions about the paper next to a point. The model asks them of a place. | A point on the edge between two faces belongs to both of them. To say which face we mean, we need the point and also a side of the edge. We call this a *place*. |
| Values are the answers, and a read is the act of asking. | We call such a question a *read*, and its result a *value*. |
| Four kinds of support stand behind the statements, and they differ in strength. | The statements are supported in four ways, some stronger than others. |
| The next two conditions speak about folded hinges. | The next two conditions concern folded hinges. |
| A folded hinge along a ray has three fates. | Three things can happen to a folded hinge along a ray. |
| The line sounds like a formality and is not one. | This may look obvious, but the usual condition fails it. |
| Whoever moves lands on the paper of the other object. | The object that moves has to land on the paper of the other one. |
| Whether a person can carry it out is a question this model does not ask. | The model does not say whether a person could fold it. |
| A line is no value. | A line is not a value. |
| Of these, three leave one state and state no condition. | Three of these steps need no condition, because their creases allow only one state. |

More pairs stand in devkit, in `packages/prose-check/testdata/corrections.md`.
When Toph corrects a sentence, add it there with the better version. The rules
are revised against that list: a rule that never catches a sentence Toph would
object to gets deleted.

## The check

```sh
prose-check <file>
printf '%s' "$text" | prose-check --ext=.md
```

Vale finds fixed phrases and nothing else, so a clean run says little about how
a text reads. Errors block. A warning or a suggestion is a reason to look at the
sentence; keep it when it is the natural way to say the thing. The
`prose-review` skill has a reader without context check a text before it goes to
colleagues.

Related: [[comments]] on what belongs in a doc at all.
