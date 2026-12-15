# Contract: which fields are checked

- Every text field, text area and editable area on every page is one of two kinds: prose or technical (see `data-model.md`).
- A technical field carries the marker `data-nospell`. Everything else is prose.
- The rule, applied by `store.js`:
  - setting on: prose fields get `spellcheck="true"`, technical fields get `spellcheck="false"`;
  - setting off: every field gets `spellcheck="false"`.
- The rule is applied when a page opens, when the setting changes, and when a field is added to the page later.
- Inline code in a note and code, diagram and Mermaid boxes are technical.
- Adding a new text field means choosing its kind; a test lists every field in every page and fails if a field named in the technical list is checked, or a field in the prose list is not.
