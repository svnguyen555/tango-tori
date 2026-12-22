/** Verifies local vocabulary deduplication, source reuse, and deletion behavior. */

import { afterEach, describe, expect, it } from "vitest";

import {
  clearVocabularyLibrary,
  deleteSource,
  deleteVocabulary,
  listSources,
  listAnkiDecks,
  listVocabulary,
  resetVocabularyDatabaseForTests,
  recordAnkiExport,
  saveSource,
  saveVocabulary,
  updateVocabulary,
} from "./vocabulary-repository";

afterEach(async () => {
  await resetVocabularyDatabaseForTests();
});

describe("saveVocabulary", () => {
  it("keeps the first card fields while linking a duplicate expression to another source", async () => {
    const firstSave = await saveVocabulary({
      expression: "巨人",
      sentence: "巨人が現れた。",
      sentenceTranslation: "A giant appeared.",
      sentenceSource: "Tatoeba",
      reading: "きょじん",
      definition: "giant",
      sourceName: "進撃の巨人",
    });
    const duplicateSave = await saveVocabulary({
      expression: " 巨人 ",
      sentence: "別の文章。",
      reading: "別のよみ",
      definition: "a different definition",
      sourceName: "日本の歴史",
    });

    const vocabulary = await listVocabulary();

    expect(firstSave.wasCreated).toBe(true);
    expect(duplicateSave.wasCreated).toBe(false);
    expect(duplicateSave.vocabulary.id).toBe(firstSave.vocabulary.id);
    expect(vocabulary).toEqual([
      expect.objectContaining({
        expression: "巨人",
        sentence: "巨人が現れた。",
        sentenceTranslation: "A giant appeared.",
        sentenceSource: "Tatoeba",
        reading: "きょじん",
        definition: "giant",
        sources: [expect.objectContaining({ name: "進撃の巨人" }), expect.objectContaining({ name: "日本の歴史" })],
      }),
    ]);
  });

  it("reuses a normalized source and filters words by that source", async () => {
    await saveVocabulary({
      expression: "経験",
      sentence: "経験を積んだ。",
      reading: "けいけん",
      definition: "experience",
      sourceName: "  日本語の本 ",
    });
    await saveVocabulary({
      expression: "複雑",
      sentence: "問題は複雑だ。",
      reading: "ふくざつ",
      definition: "complex",
      sourceName: "日本語の本",
    });

    const [source] = await listSources();
    const vocabulary = await listVocabulary(source.id);

    expect((await listSources()).map(({ name }) => name)).toEqual(["日本語の本"]);
    expect(vocabulary.map(({ expression }) => expression).sort()).toEqual(["経験", "複雑"]);
  });

  it("updates an accepted vocabulary card while preserving its source links", async () => {
    const { vocabulary } = await saveVocabulary({
      expression: "経験",
      sentence: "経験を積んだ。",
      reading: "けいけん",
      definition: null,
      sourceName: "進撃の巨人",
    });

    await updateVocabulary({
      vocabularyId: vocabulary.id,
      expression: "経験",
      sentence: "新しい経験を積んだ。",
      sentenceTranslation: "I gained new experience.",
      sentenceSource: "Tatoeba",
      reading: "けいけん",
      definition: "experience",
      sourceName: "日本語の本",
    });

    expect(await listVocabulary()).toEqual([
      expect.objectContaining({
        expression: "経験",
        sentence: "新しい経験を積んだ。",
        sentenceTranslation: "I gained new experience.",
        sentenceSource: "Tatoeba",
        definition: "experience",
        sources: [
          expect.objectContaining({ name: "進撃の巨人" }),
          expect.objectContaining({ name: "日本語の本" }),
        ],
      }),
    ]);
  });
});

describe("saveSource", () => {
  it("saves a reusable normalized source without creating vocabulary", async () => {
    const firstSource = await saveSource("  進撃の巨人 ");
    const duplicateSource = await saveSource("進撃の巨人");

    expect(duplicateSource.id).toBe(firstSource.id);
    expect(await listSources()).toEqual([expect.objectContaining({ name: "進撃の巨人" })]);
    expect(await listVocabulary()).toEqual([]);
  });
});

describe("vocabulary library deletion", () => {
  it("removes links with a source without deleting its vocabulary", async () => {
    await saveVocabulary({
      expression: "経験",
      sentence: "経験を積んだ。",
      reading: null,
      definition: null,
      sourceName: "本 A",
    });
    const [source] = await listSources();

    await deleteSource(source.id);

    expect(await listSources()).toEqual([]);
    expect(await listVocabulary()).toEqual([expect.objectContaining({ expression: "経験", sources: [] })]);
  });

  it("deletes a vocabulary record and clears the complete library", async () => {
    const { vocabulary } = await saveVocabulary({
      expression: "経験",
      sentence: "経験を積んだ。",
      reading: null,
      definition: null,
      sourceName: "本 A",
    });

    await deleteVocabulary(vocabulary.id);
    expect(await listVocabulary()).toEqual([]);

    await saveVocabulary({
      expression: "複雑",
      sentence: "問題は複雑だ。",
      reading: null,
      definition: null,
      sourceName: "本 B",
    });
    await clearVocabularyLibrary();

    expect(await listVocabulary()).toEqual([]);
    expect(await listSources()).toEqual([]);
  });
});

describe("Anki export history", () => {
  it("remembers a normalized deck name once and moves it to the most recently used position", async () => {
    await recordAnkiExport({
      deckName: " Reading ",
      fileName: "Tango Tori Reading 2026-12-18 14-35.apkg",
      vocabularyIds: ["vocabulary-1"],
    });
    await recordAnkiExport({
      deckName: "Japanese::Reading",
      fileName: "Tango Tori Japanese--Reading 2026-12-18 14-36.apkg",
      vocabularyIds: ["vocabulary-2"],
    });
    await recordAnkiExport({
      deckName: "Reading",
      fileName: "Tango Tori Reading 2026-12-18 14-37.apkg",
      vocabularyIds: ["vocabulary-3"],
    });

    expect((await listAnkiDecks()).map(({ name }) => name)).toEqual(["Reading", "Japanese::Reading"]);
  });
});