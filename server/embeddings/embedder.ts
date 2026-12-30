import { ENGLISH_STOP_WORDS } from '../utils.ts';

export interface TfIdfState {
  idf: Record<string, number>;
  vocabSize: number;
  fitted: boolean;
}

const TOKEN_RE = /[a-z0-9]{2,}/g;

function extractNgrams(text: string): string[] {
  const tokens = (text.toLowerCase().match(TOKEN_RE) || []).filter(
    (token) => !ENGLISH_STOP_WORDS.has(token),
  );
  const terms: string[] = [...tokens];
  for (let i = 0; i < tokens.length - 1; i += 1) {
    terms.push(`${tokens[i]} ${tokens[i + 1]}`);
  }
  return terms;
}

export class TfidfEmbedder {
  public readonly name = 'tfidf-lsa';
  public dimensions: number;
  private idf: Map<string, number> = new Map();
  private fitted = false;
  private readonly maxFeatures = 50_000;

  constructor(dimensions = 256) {
    this.dimensions = dimensions;
  }

  public isFitted(): boolean {
    return this.fitted;
  }

  public fit(corpus: string[]): void {
    const docFreq = new Map<string, number>();
    const numDocs = corpus.length;

    for (const doc of corpus) {
      const uniqueTerms = new Set(extractNgrams(doc));
      for (const term of uniqueTerms) {
        docFreq.set(term, (docFreq.get(term) || 0) + 1);
      }
    }

    let entries = Array.from(docFreq.entries());
    if (entries.length > this.maxFeatures) {
      entries.sort((a, b) => b[1] - a[1]);
      entries = entries.slice(0, this.maxFeatures);
    }

    this.idf.clear();
    for (const [term, df] of entries) {
      // Smooth IDF matching scikit-learn's TfidfVectorizer default
      const idfVal = Math.log((1 + numDocs) / (1 + df)) + 1;
      this.idf.set(term, idfVal);
    }

    this.dimensions = this.idf.size || this.dimensions;
    this.fitted = true;
  }

  public encodeOne(text: string): Record<string, number> {
    if (!this.fitted) {
      throw new Error(
        'TfidfEmbedder.encode() called before fit(). Call fit(corpus) on the full document corpus first.',
      );
    }

    const counts = new Map<string, number>();
    for (const term of extractNgrams(text)) {
      if (this.idf.has(term)) {
        counts.set(term, (counts.get(term) || 0) + 1);
      }
    }

    const vec: Record<string, number> = {};
    let sumSq = 0;
    for (const [term, tf] of counts.entries()) {
      const weight = tf * (this.idf.get(term) || 0);
      vec[term] = weight;
      sumSq += weight * weight;
    }

    const norm = Math.sqrt(sumSq) || 1e-12;
    for (const term of Object.keys(vec)) {
      vec[term] /= norm;
    }

    return vec;
  }

  public encode(texts: string[]): Array<Record<string, number>> {
    return texts.map((t) => this.encodeOne(t));
  }

  public getState(): TfIdfState {
    const idfObj: Record<string, number> = {};
    for (const [k, v] of this.idf.entries()) {
      idfObj[k] = v;
    }
    return {
      idf: idfObj,
      vocabSize: this.idf.size,
      fitted: this.fitted,
    };
  }

  public loadState(state: TfIdfState): void {
    this.idf = new Map(Object.entries(state.idf || {}));
    this.dimensions = state.vocabSize || this.idf.size;
    this.fitted = Boolean(state.fitted);
  }
}

export function cosineDot(a: Record<string, number>, b: Record<string, number>): number {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  const [smaller, larger] = keysA.length <= keysB.length ? [a, b] : [b, a];
  let score = 0;
  for (const key of Object.keys(smaller)) {
    const bv = larger[key];
    if (bv !== undefined) {
      score += smaller[key] * bv;
    }
  }
  return score;
}
