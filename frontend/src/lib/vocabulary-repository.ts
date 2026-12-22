/** Stores vocabulary, reading sources, Anki deck names, and export history in the browser. */

import Dexie, { type EntityTable, type Table } from "dexie";

export type SavedVocabulary = {
  id: string;
  normalizedExpression: string;
  expression: string;
  sentence: string;
  sentenceTranslation: string | null;
  sentenceSource: string | null;
  reading: string | null;
  definition: string | null;
  createdAt: string;
};

export type VocabularySource = {
  id: string;
  name: string;
  normalizedName: string;
  createdAt: string;
};

type VocabularySourceLink = {
  vocabularyId: string;
  sourceId: string;
};

export type SavedVocabularyWithSources = SavedVocabulary & {
  sources: VocabularySource[];
};

export type AnkiDeck = {
  id: string;
  name: string;
  normalizedName: string;
  createdAt: string;
  lastUsedAt: string;
};

export type AnkiExportRecord = {
  id: string;
  deckId: string;
  vocabularyIds: string[];
  fileName: string;
  exportedAt: string;
};

export type SaveVocabularyInput = {
  expression: string;
  sentence: string;
  sentenceTranslation?: string | null;
  sentenceSource?: string | null;
  reading: string | null;
  definition: string | null;
  sourceName: string | null;
};

export type SaveVocabularyResult = {
  vocabulary: SavedVocabulary;
  wasCreated: boolean;
};

export type UpdateVocabularyInput = SaveVocabularyInput & {
  vocabularyId: string;
};

class TangoToriDatabase extends Dexie {
  vocabulary!: EntityTable<SavedVocabulary, "id">;
  sources!: EntityTable<VocabularySource, "id">;
  vocabularySources!: Table<VocabularySourceLink, [string, string]>;
  ankiDecks!: EntityTable<AnkiDeck, "id">;
  ankiExports!: EntityTable<AnkiExportRecord, "id">;

  constructor() {
    super("tango-tori");
    this.version(1).stores({
      vocabulary: "id,&normalizedExpression,createdAt",
      sources: "id,&normalizedName,name,createdAt",
      vocabularySources: "[vocabularyId+sourceId],vocabularyId,sourceId",
    });
    this.version(2).stores({
      vocabulary: "id,&normalizedExpression,createdAt",
      sources: "id,&normalizedName,name,createdAt",
      vocabularySources: "[vocabularyId+sourceId],vocabularyId,sourceId",
      ankiDecks: "id,&normalizedName,lastUsedAt,createdAt",
      ankiExports: "id,deckId,exportedAt,*vocabularyIds",
    });
    this.version(3).stores({
      vocabulary: "id,&normalizedExpression,createdAt",
      sources: "id,&normalizedName,name,createdAt",
      vocabularySources: "[vocabularyId+sourceId],vocabularyId,sourceId",
      ankiDecks: "id,&normalizedName,lastUsedAt,createdAt",
      ankiExports: "id,deckId,exportedAt,*vocabularyIds",
    });
  }
}

const database = new TangoToriDatabase();

function createId(prefix: string): string {
  return globalThis.crypto?.randomUUID?.() ?? `${prefix}-${Date.now()}-${Math.random()}`;
}

export function normalizeVocabularyText(value: string): string {
  return value.normalize("NFKC").trim();
}

function normalizeDeckName(value: string): string {
  return normalizeVocabularyText(value).toLocaleLowerCase("ja-JP");
}

function optionalText(value: string | null): string | null {
  if (value === null) {
    return null;
  }

  const normalizedValue = value.trim();
  return normalizedValue || null;
}

async function findOrCreateSource(sourceName: string): Promise<VocabularySource> {
  const name = normalizeVocabularyText(sourceName);
  const normalizedName = name.toLocaleLowerCase("ja-JP");
  const existingSource = await database.sources.where("normalizedName").equals(normalizedName).first();
  if (existingSource) {
    return existingSource;
  }

  const source: VocabularySource = {
    id: createId("source"),
    name,
    normalizedName,
    createdAt: new Date().toISOString(),
  };
  await database.sources.add(source);
  return source;
}

export async function saveSource(sourceName: string): Promise<VocabularySource> {
  const name = normalizeVocabularyText(sourceName);
  if (!name) {
    throw new Error("Enter a book or source title before saving it.");
  }

  return database.transaction("rw", database.sources, () => findOrCreateSource(name));
}

export async function saveVocabulary(input: SaveVocabularyInput): Promise<SaveVocabularyResult> {
  const expression = normalizeVocabularyText(input.expression);
  if (!expression) {
    throw new Error("Enter a word before saving it to your vocabulary list.");
  }

  const normalizedExpression = expression.toLocaleLowerCase("ja-JP");
  const sourceName = optionalText(input.sourceName);

  return database.transaction("rw", database.vocabulary, database.sources, database.vocabularySources, async () => {
    let vocabulary = await database.vocabulary
      .where("normalizedExpression")
      .equals(normalizedExpression)
      .first();
    const wasCreated = vocabulary === undefined;

    if (!vocabulary) {
      vocabulary = {
        id: createId("vocabulary"),
        normalizedExpression,
        expression,
        sentence: input.sentence.trim(),
        sentenceTranslation: optionalText(input.sentenceTranslation ?? null),
        sentenceSource: optionalText(input.sentenceSource ?? null),
        reading: optionalText(input.reading),
        definition: optionalText(input.definition),
        createdAt: new Date().toISOString(),
      };
      await database.vocabulary.add(vocabulary);
    }

    if (sourceName) {
      const source = await findOrCreateSource(sourceName);
      await database.vocabularySources.put({ vocabularyId: vocabulary.id, sourceId: source.id });
    }

    return { vocabulary, wasCreated };
  });
}

export async function updateVocabulary(input: UpdateVocabularyInput): Promise<SavedVocabulary> {
  const expression = normalizeVocabularyText(input.expression);
  if (!expression) {
    throw new Error("Enter a word before saving changes to your vocabulary list.");
  }

  const normalizedExpression = expression.toLocaleLowerCase("ja-JP");
  const sourceName = optionalText(input.sourceName);

  return database.transaction(
    "rw",
    database.vocabulary,
    database.sources,
    database.vocabularySources,
    async () => {
      const vocabulary = await database.vocabulary.get(input.vocabularyId);
      if (!vocabulary) {
        throw new Error("This vocabulary card is no longer available in local storage.");
      }

      const conflictingVocabulary = await database.vocabulary
        .where("normalizedExpression")
        .equals(normalizedExpression)
        .first();
      if (conflictingVocabulary && conflictingVocabulary.id !== vocabulary.id) {
        throw new Error(
          `${expression} is already saved as another vocabulary card. Keep one expression per card.`,
        );
      }

      const updatedVocabulary: SavedVocabulary = {
        ...vocabulary,
        normalizedExpression,
        expression,
        sentence: input.sentence.trim(),
        sentenceTranslation: optionalText(input.sentenceTranslation ?? null),
        sentenceSource: optionalText(input.sentenceSource ?? null),
        reading: optionalText(input.reading),
        definition: optionalText(input.definition),
      };
      await database.vocabulary.put(updatedVocabulary);

      if (sourceName) {
        const source = await findOrCreateSource(sourceName);
        await database.vocabularySources.put({ vocabularyId: vocabulary.id, sourceId: source.id });
      }

      return updatedVocabulary;
    },
  );
}

export async function listSources(): Promise<VocabularySource[]> {
  return database.sources.orderBy("name").toArray();
}

export async function listVocabulary(sourceId?: string): Promise<SavedVocabularyWithSources[]> {
  const vocabulary = sourceId
    ? await database.vocabularySources
        .where("sourceId")
        .equals(sourceId)
        .toArray()
        .then((links) => database.vocabulary.bulkGet(links.map((link) => link.vocabularyId)))
        .then((records) => records.filter((record): record is SavedVocabulary => record !== undefined))
    : await database.vocabulary.toArray();
  const sources = await database.sources.toArray();
  const sourcesById = new Map(sources.map((source) => [source.id, source]));
  const links = await database.vocabularySources.toArray();
  const sourceIdsByVocabularyId = new Map<string, string[]>();

  for (const link of links) {
    const sourceIds = sourceIdsByVocabularyId.get(link.vocabularyId) ?? [];
    sourceIdsByVocabularyId.set(link.vocabularyId, [...sourceIds, link.sourceId]);
  }

  return vocabulary
    .map((record) => ({
      ...record,
      sources: (sourceIdsByVocabularyId.get(record.id) ?? [])
        .map((sourceId) => sourcesById.get(sourceId))
        .filter((source): source is VocabularySource => source !== undefined)
        .sort((left, right) => left.name.localeCompare(right.name, "ja")),
    }))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export async function listAnkiDecks(): Promise<AnkiDeck[]> {
  return database.ankiDecks.orderBy("lastUsedAt").reverse().toArray();
}

async function findOrCreateAnkiDeck(deckName: string): Promise<AnkiDeck> {
  const name = normalizeVocabularyText(deckName);
  if (!name) {
    throw new Error("Enter an Anki deck name before exporting.");
  }

  const normalizedName = normalizeDeckName(name);
  const existingDeck = await database.ankiDecks.where("normalizedName").equals(normalizedName).first();
  const timestamp = new Date().toISOString();
  if (existingDeck) {
    const updatedDeck = { ...existingDeck, name, lastUsedAt: timestamp };
    await database.ankiDecks.put(updatedDeck);
    return updatedDeck;
  }

  const deck: AnkiDeck = {
    id: createId("anki-deck"),
    name,
    normalizedName,
    createdAt: timestamp,
    lastUsedAt: timestamp,
  };
  await database.ankiDecks.add(deck);
  return deck;
}

export async function recordAnkiExport(input: {
  deckName: string;
  fileName: string;
  vocabularyIds: string[];
}): Promise<AnkiExportRecord> {
  const vocabularyIds = [...new Set(input.vocabularyIds)];
  if (vocabularyIds.length === 0) {
    throw new Error("Add at least one vocabulary card before recording an export.");
  }

  return database.transaction("rw", database.ankiDecks, database.ankiExports, async () => {
    const deck = await findOrCreateAnkiDeck(input.deckName);
    const exportRecord: AnkiExportRecord = {
      id: createId("anki-export"),
      deckId: deck.id,
      vocabularyIds,
      fileName: input.fileName,
      exportedAt: new Date().toISOString(),
    };
    await database.ankiExports.add(exportRecord);
    return exportRecord;
  });
}

export async function deleteVocabulary(vocabularyId: string): Promise<void> {
  await database.transaction("rw", database.vocabulary, database.vocabularySources, async () => {
    await database.vocabulary.delete(vocabularyId);
    await database.vocabularySources.where("vocabularyId").equals(vocabularyId).delete();
  });
}

export async function deleteSource(sourceId: string): Promise<void> {
  await database.transaction("rw", database.sources, database.vocabularySources, async () => {
    await database.sources.delete(sourceId);
    await database.vocabularySources.where("sourceId").equals(sourceId).delete();
  });
}

export async function clearVocabularyLibrary(): Promise<void> {
  await database.transaction("rw", database.vocabulary, database.sources, database.vocabularySources, database.ankiDecks, database.ankiExports, async () => {
    await database.vocabulary.clear();
    await database.sources.clear();
    await database.vocabularySources.clear();
    await database.ankiDecks.clear();
    await database.ankiExports.clear();
  });
}

export async function resetVocabularyDatabaseForTests(): Promise<void> {
  await database.delete();
  await database.open();
}