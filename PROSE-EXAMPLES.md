# CodeShape prose examples

Open this file in CodeShape and set the width to 56. The first copy stays literal inside a code fence. Below each fence, the same source appears without that wrapper, so CodeShape applies its own formatting. The fenced-content and syntax-color examples intentionally contain fences in the source itself. The examples cover formatter behavior, not every spelling of every connector.

The examples are ordered by how much they change the reading layout: whole blocks and headings first, then line breaks and indentation, then inline colors and cues. The numbers are reading order, not formatter rule priority.

## 1. Blank lines separate source paragraphs

A blank source line separates blocks instead of just starting another row in the same block.

```
Check the logs.

Read the settings.

The service is running.

The backup is ready.
```

Check the logs.

Read the settings.

The service is running.

The backup is ready.

## 2. Explicit Markdown headings

CodeShape keeps the heading markers and levels, and separates each heading from its body.

```
## Connection setup
The service is ready.

### Checking the logs
The report is ready.
```

## Connection setup
The service is ready.

### Checking the logs
The report is ready.

## 3. Inferred headings

A short standalone block without sentence-ending punctuation can become a heading even without Markdown markers. Inferred headings sit one level below the latest explicit heading (up to level 6), so both inferred headings below render as `###`.

```
Connection setup

The service is ready.

Reading the logs

The report is ready.
```

Connection setup

The service is ready.

Reading the logs

The report is ready.

## 4. Nested lists

Child indentation stays intact. A parent and its children share a precise highlight group.

```
- Connection socket:
    - read
    - write
    - close

1. Start the service
    - Read the settings
    - Check the port
```

- Connection socket:
    - read
    - write
    - close

1. Start the service
    - Read the settings
    - Check the port

## 5. Fenced content stays literal

The Display examples are themselves fenced because they demonstrate literal code and diagrams. Their spaces and internal blank lines are preserved.

````
```
client        server

    <== response
```

~~~
  left        right

      -->
~~~
````

```
client        server

    <== response
```

~~~
  left        right

      -->
~~~

## 6. Sentence break

```
The service is back. Check the logs.

Dr. Lee checked the logs. The service was fine.
```

The service is back. Check the logs.

Dr. Lee checked the logs. The service was fine.

## 7. Connector starts an indented line

```
The connection timed out so we had to restart the whole service.

We ran another check so that we could confirm the service was healthy.
```

The connection timed out so we had to restart the whole service.

We ran another check so that we could confirm the service was healthy.

## 8. Nested clause indents one level deeper

```
We restarted the service because the network was down unless the backup had already taken over.

We kept the backup running because the server might fail again if the temperature kept rising.
```

We restarted the service because the network was down unless the backup had already taken over.

We kept the backup running because the server might fail again if the temperature kept rising.

## 9. Paired so … that

In this recognized pattern, so stays with the verb, and that can begin an indented result clause. Both words share a Degree / result label.

```
God so loved the world, that he gave his only Son to save it.

The team so valued the old system, that they kept it running for another year.
```

God so loved the world, that he gave his only Son to save it.

The team so valued the old system, that they kept it running for another year.

## 10. Long aside gets its own muted line

```
The service restarted (which took longer than we expected) and we checked the logs.

The team reviewed the plan (including the new backup procedure) before the meeting began.
```

The service restarted (which took longer than we expected) and we checked the logs.

The team reviewed the plan (including the new backup procedure) before the meeting began.

## 11. Punctuation breaks the line without a connector

```
The diagnostics finished successfully; the service restarted without errors.

The team finished the inspection — the manager signed the final report.
```

The diagnostics finished successfully; the service restarted without errors.

The team finished the inspection — the manager signed the final report.

## 12. Transitions at a boundary versus inside a clause

However can introduce a new row after the semicolon. Therefore stays inline here even though it has an Inference label.

```
The first inspection revealed several defects; however, the team was able to repair them.

I therefore urge you to check the logs.
```

The first inspection revealed several defects; however, the team was able to repair them.

I therefore urge you to check the logs.

## 13. Hard-wrapped lines rejoin; short standalone lines stay separate

The first pair of source lines is rejoined before wrapping; the second stays as two standalone rows.

```
The installer records the date and the exact name
of the machine used during setup.

Check the logs.
Read the settings.
```

The installer records the date and the exact name
of the machine used during setup.

Check the logs.
Read the settings.

## 14. Width alone causes a wrap

```
The installer records the date and the name of the machine that ran the original setup.

The report contains a detailed summary of the equipment used during the inspection.
```

The installer records the date and the name of the machine that ran the original setup.

The report contains a detailed summary of the equipment used during the inspection.

## 15. Since before a clause versus since before a time phrase

Since gets Reason / time before a recognized clause, not before last year.

```
We kept the old service running since the replacement was still unavailable.

The old service has been running since last year.
```

We kept the old service running since the replacement was still unavailable.

The old service has been running since last year.

## 16. Result so versus degree so

The first so is labeled Result; the second one modifies cold and stays uncolored.

```
The connection timed out so we had to restart.

It was so cold that my hands hurt.
```

The connection timed out so we had to restart.

It was so cold that my hands hurt.

## 17. Causal for versus recipient for

The first for is labeled Reason; the second is not a clause connector.

```
We left early, for the roads were closing.

Bring food for the people.
```

We left early, for the roads were closing.

Bring food for the people.

## 18. Conjunction between clauses versus within a list of things

The first and joins clauses and is labeled Addition. The second and joins nouns and stays uncolored.

```
We ran the checks and the server was still slow.

We bought cables and adapters.
```

We ran the checks and the server was still slow.

We bought cables and adapters.

## 19. Still as a concession versus still inside a clause

Still is colored in the first example, not the second.

```
Still, we continued to check the network.

The network was still slow.
```

Still, we continued to check the network.

The network was still slow.

## 20. Connector gets color but stays inline

```
I therefore urge you to check the logs.

We also checked the backup.
```

I therefore urge you to check the logs.

We also checked the backup.

## 21. Negation

Negations get their own color without forcing a break.

```
Do not disconnect the cable.

The backup never ran without a power source.
```

Do not disconnect the cable.

The backup never ran without a power source.

## 22. Quoted text

Paired curly or straight quotes get quote styling when the quoted text fits on a rendered row.

```
The operator said, “Keep the backup running.”

Lee replied, "Check the logs first."
```

The operator said, “Keep the backup running.”

Lee replied, "Check the logs first."

## 23. URLs

HTTP and HTTPS URLs get link styling.

```
Read https://example.org/setup first.

The logs are at https://example.org/status today.
```

Read https://example.org/setup first.

The logs are at https://example.org/status today.

## 24. Numbers and units

Recognized numeric forms get number coloring.

```
The test took 12s and passed on the 2nd run.

The load fell by 25% after the update.
```

The test took 12s and passed on the 2nd run.

The load fell by 25% after the update.

## 25. Acronyms and likely names

Acronyms and likely names get separate colors. Capitalization is a heuristic, not a name detector.

```
We asked Alice to check the CPU.

The team sent Morgan the DNS report.
```

We asked Alice to check the CPU.

The team sent Morgan the DNS report.

## 26. Inline punctuation

Punctuation can be muted without triggering a line break. This short parenthetical also stays inline.

```
The report is ready (at last).

Check the logs, then call.
```

The report is ready (at last).

Check the logs, then call.

## 27. Recognized code fences get syntax colors and wrap into reading rows

Recognized tags wrap long lines to the reading width. Continuations get their own row number; source line breaks and indentation stay intact in the editor and when using the Copy buttons. Untagged, plain-text, and unsupported fences stay unwrapped.

````
```go
func main() {
    println("ready")
}
```

```python
def ready():
    return True
```
````

```go
func main() {
    println("ready")
}
```

```python
def ready():
    return True
```

## example

### 1. Low benefit — a little story


At midnight, the clock on the kitchen wall was seven minutes ahead of the clock on the oven. The laptop disagreed with both. Mara had meant to fix the kitchen clock for months. By now, she liked having three versions of midnight in the same room.


### 2. Normal benefit — an explanation with cause and contrast


Two computers can disagree about the time because their clocks drift at slightly different rates. A time server helps them stay close, but a slow network makes it hard to know exactly when a reply was sent. The clocks may agree closely enough for a calendar reminder, yet still disagree about which of two nearly simultaneous requests arrived first.


### 3. High benefit — a procedure with sequences, conditions, and exceptions


When two servers disagree about which request came first, do not sort their logs by timestamp alone. First, find the request ID in both logs, then trace where it was sent and received, then compare only the events whose order you can establish.

If server A sent a request that server B received, the send happened before the receive, even though B's clock might show an earlier time. If two requests never interacted and the clocks disagree by more than the gap between their timestamps, the timestamps alone cannot tell you which came first. Mark that order as unknown rather than guessing.
