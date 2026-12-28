# Text that is written to look like a line of the app

Someone can write a post or a message whose words copy what the app itself
says, such as "brianKantor changed the group's title to: Bike trip" or "This
person publishes with a newer version of nntp2". No rule about a file can
refuse this, since it is ordinary text, so [sanitizers](sanitizers.md) leaves
it out. This work makes what a person wrote look unlike what the app says.

## Open questions

1. How the page sets a person's text apart, so that no text can pass for a
   line of the app: a frame, a colour, a place. `feed show` already puts a bar
   before each line of an item's text.
2. Which lines of the app are worth copying, and whether each can be told
   from a text today.
3. Whether Markdown gives a text too much: a heading, a rule, a quote.
