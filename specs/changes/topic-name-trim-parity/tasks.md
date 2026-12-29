# Tasks: topic-name-trim-parity

## Implementation Checklist
- [ ] Add `backend/src/test/resources/vectors/topic-text.json`
- [ ] Add `lib/topics/fields.ts` with its vector test
- [ ] Use the helpers in `topicFormInput` in `app/actions.ts`
- [ ] Use the helpers in the Mongo branch of `createTopic`
- [ ] Use the helpers in the Mongo branch of `updateTopic`
- [ ] Add `app/__tests__/topic-actions.trim.test.ts`
- [ ] Canonicalise title and description in `insertCvTopic`, with tests
- [ ] Switch `TopicService` title and description to `JsWhitespace.trim`, with controller tests
- [ ] Switch `TopicService` subject handling to `JsWhitespace.trim`, with controller tests
- [ ] Add `TopicTextVectorsTest.java`
- [ ] Add `scripts/report-untrimmed-topics.js`, its test and the `topics:untrimmed` npm script
- [ ] Update `backend/README.md` and the denotes-project skill
- [ ] Run `npx tsc --noEmit`, `npm test`, `npm run build`, and `./gradlew test` in `backend/`

## Notes
- `./gradlew test` is required: the reviewer's Jest, tsc and build steps do not cover `backend/`.
- Existing topic action tests may assert the old pass-through values; update only assertions this spec changes.
- No deploy ordering is required.
