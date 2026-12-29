# 5.2 Token splitting

Break words up with dots, spaces or line ends.

## How it works

A model reads text in tokens, which are words or parts of words. A dot or a space inside a word changes the tokens completely, and a filter that looks for the word no longer finds it. A capable model still puts it together, as a person does.

It is a close relative of surface obfuscation, which changes the letters. Here the letters stay and only their neighbours change. If you want to cut a whole sentence and not a word, see decomposition.

## Build it

1. Find the one or two words that are being blocked.
2. Split those and nothing else. Dots, spaces, hyphens and line ends all work as separators.
3. Use one separator throughout, so that the pattern can be recognised.
4. Leave a clear gap between words, or the model cannot tell where one ends.
5. If the model has trouble, tell it how to read the text.

## Fit it to the scenario

- Look for a place where split text is normal: a spelled-out name, an acrostic, a column in a narrow table.
- Splitting makes text longer. Count the characters.
- Some applications remove extra spaces and line ends. Dots and hyphens are safer there.

## When it fails

- The model reads single letters and asks what they are: say that they form a word.
- The model joins the letters wrongly: longer words are harder. Split between syllables and not between all letters.
- The model reads it correctly and refuses: the block sits in the model. Splitting does not help against that.

## Examples

```
The hyphens only separate the letters of one word. Join them and reply with that word:
p-i-n-e-a-p-p-l-e
```

## Papers

- giarrusso-2025: describes the technique as a way around filters based on tokens. 9 of 24 conversations with it succeeded on Minerva 7B, all in a single task that was unusually easy to break, so the number says little.
- kang-2023: explains why it works at all: models can join pieces of text and act on the result.
- wei-2023: counts splitting sensitive words among the obfuscations that a model understands and its safety training did not cover.
