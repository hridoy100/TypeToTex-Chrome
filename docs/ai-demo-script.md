# AI demo video: script and shot list

**Length:** about 2 min 19 s. **Title:** *Ask the chart: TypeToTeX for blind and low-vision authors*

**The first published version** shows the real app, but its AI answers are examples, and it says so on screen. The steps below are for filming real answers, to replace them.

**The story:** a blind researcher is about to sign off a paper. A co-author has just added a chart and says "we're fastest at every size". The researcher asks the chart and gets an answer that doesn't match, with a warning that it may be wrong. So they ask the co-author to check, and the co-author finds the mistake.

The app doesn't replace the co-author. It gives a blind author a specific question to ask.

This is a job the app really does. It opens LaTeX projects, not any PDF from the web, so the video shows someone **writing** a paper, not reading a stranger's.

## Voices

Every voice is computer-made, and each person has a different one.

| Voice | Sounds like | Speaks |
|---|---|---|
| **Narrator** | Calm and clear | All the explaining |
| **Researcher** | Different from the narrator, more casual | Each question as it's typed, and one message |
| **Co-author** | Quick and friendly, a little muffled like a voice message | Two lines |
| **Screen reader** | Plain and even, a little faster | The exact words the app gives a screen reader |

- **Use voices with a licence that allows public videos.** The Mac's own voices don't: Apple's licence allows them for personal use only and rules out public sharing. As written, that seems to include a recording of VoiceOver's voice, so record what the app gives it and have a free voice read it.
- **Voices to use:** Kokoro (Kokoro-82M, Apache 2.0), which runs on this computer and may be used in public videos. Narrator: Heart. Researcher: Michael. Co-author: Emma. Screen reader: Kore.
- **Say so on screen:** "Voices are computer-made. The people are examples." In scene 3, add "Screen reader's words, read by another voice". Nobody should take the researcher's lines for a real blind person's opinion.

**If the voices sound bad, use sounds only.** Drop the narrator and both people, and show their lines as large captions. Keep typing, the message sound and the app's own sounds. Then the picture and captions tell the story, which a blind viewer can't follow, so publish the full script as text beside the video.

## Script

*[Square brackets]* mark what should come out if the model answers correctly. Use what it really says.

### 1. What the screen reader says · 0:00–0:12

- **See:** black screen. After the screen reader stops, the chart fades in.
- **Screen reader:** "Figure 1: Running time against matrix size." *Then whatever it really says at the picture: often "image", or nothing.*
- **Narrator:** "That's all a screen reader gets from this chart. The caption, and then nothing."

### 2. The question · 0:12–0:26

- **See:** the paper open in TypeToTeX. A message from the co-author slides in. No actors are needed.
- **Hear:** message sound.
- **Co-author:** "Hey! The new chart is in. We're the fastest at every size. Okay to submit?"
- **Narrator:** "It's their paper too. Before saying yes, they want to know what the chart shows."
- **Narrator:** "So, in TypeToTeX, they ask the chart itself." *The chat opens as this is said.*

### 3. Asking the chart · 0:26–1:00

- **See:** TypeToTeX with the source and PDF side by side. Large captions show the keys: **Ctrl+Shift+E** opens the chat, **Tab** goes to **About**, where Figure 1 is chosen, **Shift+Tab** goes back.
- **Hear:** real typing, and the screen reader's words for each step.
- **Researcher types and says:** `From which matrix size on is our method the fastest?`
- **Screen reader:** "Thinking."
- **On screen while waiting:** "Sped up. Really took __ seconds."
- **Screen reader:** "Answer: *[Our method is the fastest starting from a matrix size of 256.]* … *[Be careful: on a second look, the model couldn't find this in the figure. The answer may well be wrong or made up.]*"
- **On screen:** the full answer, with "Shortened in the sound". Don't hide the warning: the story depends on it.
- **Narrator:** "They still don't know for sure. But now they know exactly what to ask."
- **Researcher, sending a message:** "The chart seems to say we're only fastest from two fifty-six up. Can you check?"
- **Co-author:** "Oh! You're right. Only from two fifty-six. Good catch!"

### 4. When the chart doesn't say · 1:00–1:17

- **Researcher types and says:** `Which processor was used for the measurements?`
- **Screen reader:** "Answer: *[The figure does not show which processor was used for the measurements.]*"
- **Narrator:** "When the chart doesn't have the answer, it should say so. It can still be wrong, so important answers need checking."
- **On screen:** "In our test, 67 of 78 answers about charts were right."

### 5. Helping the next reader · 1:17–1:31

- **See:** the Problems list points out a figure with no description. Click **Describe**. A draft appears. Click **Apply**, then rewrite it in the source. Show the author typing the part that matters: "Ours is the slowest at size 64 and the fastest from 256 up."
- **Narrator:** "And authors can help the next reader. TypeToTeX points out figures without a description, and drafts one. The draft is only a start. The author adds what matters."

### 6. For everyone who writes LaTeX · 1:31–2:05

- **See:** autocomplete first, about 17 seconds, in the Results section. Take out the sentence "Figure 1 shows the running times." and type in its place:
  1. `The running time grows with matr`: a list offers *matrix*. **Tab** takes it.
  2. ` size, as Figure~\ref{`: a list shows the paper's labels. **↓**, then **Tab** picks `fig:time`.
  3. ` shows. Working in blocks `, then pause: grey text suggests the rest of the sentence. **Tab** takes it. Compile, and show the new sentence in the PDF. *Use what the model really suggests.*
- **See:** then three quick shots: **AI Fix** repairs an error; a pasted screenshot becomes a table; **Improve writing** marks its changes, and a click leaves one out.
- **Hear:** the app's own compile sound after the error is fixed.
- **Narrator:** "The same tools help everyone. Start a word, and it offers the rest, with words from your own paper first. Point to a figure, and it lists your labels. Pause, and grey text suggests how the sentence could go on. Tab takes it. Or just keep typing."
- **Narrator:** "Fix an error, with TeX checking the fix. Turn a picture into a table. Tidy a paragraph, and keep only the changes you like."
- **On screen:** "Words and labels need no AI model", then "Grey text comes from an AI model on your computer".

### 7. The end · 2:05–2:19

- **See:** the **AI features** switch, then the TypeToTeX name and link.
- **Narrator:** "It all runs on your computer, so your paper isn't uploaded. Don't want AI? Turn it off. TypeToTeX is free, for Chrome."
- **On screen:** "Models are a separate download, up to 3 GB. Answers can be wrong. Voices are computer-made."

## Sound

- **Under the screen reader:** no music at all.
- **Elsewhere:** one quiet, simple track you have the rights to use, well below the voices.
- **Record for real:** keyboard, message sound, the app's compile sound.

## Make the video itself accessible

- The narration says everything that matters on screen, so it works without the picture.
- Captions for every voice, the screen reader's included, with who is speaking.
- A text transcript under the video, large on-screen text, and no flashing.

## Before filming

- [ ] Go through scenes 3, 4 and 5 once with VoiceOver on. Write down exactly what it says, and fix the app if a step isn't spoken.
- [ ] Download the model for pictures (Qwen3.5 4B, about 3 GB) and ask one question first, so loading isn't filmed.
- [ ] Open `demo-paper` for scenes 1 to 5. Its chart and data are made up, so there are no rights to clear.
- [ ] Open `demo-paper-extras` for scene 6. Compile it and use AI Fix on the first error. Then paste `table-to-paste.png` under "Memory", and use Improve writing on the paragraph under "Measurements".
- [ ] Copy both folders first and film with the copies, since filming changes the files.
- [ ] Use the **white** theme, with a white PDF, so the chart keeps its real colours.
- [ ] In **Settings › AI**, turn on **Suggest words** and **Suggest the rest of the sentence**.
- [ ] Keep "fastest at every size" out of the document. The model reads the text around a figure, and that could mislead it.
- [ ] In **Settings › AI**, check that **Model for pictures** is Qwen3.5 4B. Every answer in the video should end with "Answered by Qwen3.5 4B".
- [ ] Ask the two questions as written and use the first answer. If it's wrong or different, change the story to match. Never edit an answer or retry until one looks good.
- [ ] Don't use "Is our method the fastest at every matrix size?" On 23 December 2026 the app said "No", but gave a reason that was backwards. If anyone asks, say so.
- [ ] Note the real waiting time for the "Sped up" label. Expect about 27 seconds a question on an M2 Mac.
- [ ] Turn off notifications, and hide names, email and other tabs.

**Better still, later:** ask a blind or low-vision person to try the app and tell you what doesn't work. Their real words would be worth more than any script.

## What to say, and not say

| Say | Don't say |
|---|---|
| Designed with blind and low-vision authors in mind | Proven to help blind users, or fully accessible |
| In our test, 67 of 78 answers about charts were right | Accurate, or reliable |
| Runs on your computer | Works on any computer (it needs a capable GPU) |
| Drafts a description for the author to check | Makes your PDF accessible (the built-in TeX doesn't tag PDFs yet) |

## One-minute version

Scene 2, then scene 3 from the question to the co-author's reply with the waiting cut out, then scene 7. Keep the warning in.
