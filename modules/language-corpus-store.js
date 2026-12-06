"use strict";

const crypto = require("node:crypto");
const { Pool } = require("pg");
const DATABASE_URL = String(process.env.ULUGBEK_DATABASE_URL || "").trim();
const LANGUAGES = new Set(["uz", "en", "ru"]);
let pool = null, schemaPromise = null, lastError = null;

function getPool() {
  if (!DATABASE_URL) return null;
  if (!pool) {
    pool = new Pool({ connectionString: require("./postgres-connection").normalizePostgresConnectionString(DATABASE_URL), max: 2, connectionTimeoutMillis: 7000, idleTimeoutMillis: 10000, keepAlive: true });
    pool.on("error", error => { lastError = String(error.message || error).slice(0, 180); });
  }
  return pool;
}
function sha(value) { return crypto.createHash("sha256").update(String(value)).digest("hex"); }
function normalize(value) {
  return String(value || "").normalize("NFC").toLocaleLowerCase().replace(/[’‘ʻʼ]/g, "'").replace(/\s+/g, " ").trim();
}
function splitSentences(value) {
  return String(value || "").replace(/\r/g, "").split(/(?<=[.!?。！？])\s+|\n+/u)
    .map(text => text.trim()).filter(text => text.length >= 12 && text.length <= 1200);
}
async function ensureSchema() {
  if (!DATABASE_URL) throw new Error("ULUGBEK_DATABASE_URL sozlanmagan.");
  if (schemaPromise) return schemaPromise;
  schemaPromise = (async () => {
    const db = getPool();
    await db.query("CREATE TABLE IF NOT EXISTS ulugbek_language_corpus_sources (source_id TEXT PRIMARY KEY, source_url TEXT NOT NULL UNIQUE, title TEXT NOT NULL, language TEXT NOT NULL CHECK (language IN ('uz','en','ru')), content TEXT NOT NULL, content_hash TEXT NOT NULL, author TEXT NOT NULL DEFAULT '', license TEXT NOT NULL DEFAULT '', license_url TEXT NOT NULL DEFAULT '', attribution TEXT NOT NULL DEFAULT '', source_agent TEXT NOT NULL DEFAULT '', quality TEXT NOT NULL DEFAULT '', review_status TEXT NOT NULL DEFAULT 'pending-review', training_scope TEXT NOT NULL DEFAULT 'language-patterns-only', factual_use_allowed BOOLEAN NOT NULL DEFAULT FALSE, collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
    await db.query("ALTER TABLE ulugbek_language_corpus_sources ADD COLUMN IF NOT EXISTS license_url TEXT NOT NULL DEFAULT ''");
    await db.query("CREATE TABLE IF NOT EXISTS ulugbek_language_corpus_sentences (sentence_hash TEXT PRIMARY KEY, language TEXT NOT NULL CHECK (language IN ('uz','en','ru')), sentence_text TEXT NOT NULL, token_count INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
    await db.query("CREATE TABLE IF NOT EXISTS ulugbek_language_sentence_sources (sentence_hash TEXT NOT NULL REFERENCES ulugbek_language_corpus_sentences(sentence_hash) ON DELETE CASCADE, source_id TEXT NOT NULL REFERENCES ulugbek_language_corpus_sources(source_id) ON DELETE CASCADE, PRIMARY KEY (sentence_hash, source_id))");
    await db.query("CREATE TABLE IF NOT EXISTS ulugbek_language_model_state (model_key TEXT PRIMARY KEY, model_json JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
    await db.query("CREATE INDEX IF NOT EXISTS ulugbek_language_sources_language_idx ON ulugbek_language_corpus_sources(language, updated_at DESC)");
    await db.query("CREATE INDEX IF NOT EXISTS ulugbek_language_sentences_language_idx ON ulugbek_language_corpus_sentences(language)");
    await db.query("CREATE INDEX IF NOT EXISTS ulugbek_language_sources_review_idx ON ulugbek_language_corpus_sources(review_status, factual_use_allowed)");
    await db.query("CREATE INDEX IF NOT EXISTS ulugbek_language_sources_fts_idx ON ulugbek_language_corpus_sources USING GIN (to_tsvector('simple', coalesce(title,'') || ' ' || content))");
    lastError = null;
    return true;
  })().catch(error => { schemaPromise = null; lastError = String(error.message || error).slice(0, 180); throw error; });
  return schemaPromise;
}
async function persistEntries(entries) {
  await ensureSchema();
  const client = await getPool().connect();
  let sourcesInserted = 0, sentencesInserted = 0, linksInserted = 0;
  try {
    await client.query("BEGIN");
    for (const entry of Array.isArray(entries) ? entries : []) {
      const source = String(entry?.source || "").trim();
      const content = String(entry?.content || "").replace(/\s+/g, " ").trim().slice(0, 12000);
      const language = String(entry?.language || "").toLowerCase();
      const consentedVoice = /^user:\/\/voice\/[a-f0-9]{64}$/i.test(source) && entry?.agent === "UserVoiceLanguageLearningAgent" && entry?.quality === "user-consented-voice-transcript" && entry?.status === "pending-review";
      if ((!/^https:\/\//i.test(source) && !consentedVoice) || source.length > 2000 || !LANGUAGES.has(language) || content.length < 12) continue;
      const sourceId = sha(source), contentHash = sha(normalize(content));
      const parsedDate = new Date(entry.createdAt || Date.now());
      const collectedAt = Number.isNaN(parsedDate.getTime()) ? new Date().toISOString() : parsedDate.toISOString();
      const sourceResult = await client.query(
        "INSERT INTO ulugbek_language_corpus_sources (source_id,source_url,title,language,content,content_hash,author,license,license_url,attribution,source_agent,quality,review_status,training_scope,factual_use_allowed,collected_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW()) ON CONFLICT (source_url) DO UPDATE SET title=EXCLUDED.title,language=EXCLUDED.language,content=EXCLUDED.content,content_hash=EXCLUDED.content_hash,author=EXCLUDED.author,license=EXCLUDED.license,license_url=EXCLUDED.license_url,attribution=EXCLUDED.attribution,source_agent=EXCLUDED.source_agent,quality=EXCLUDED.quality,review_status=CASE WHEN ulugbek_language_corpus_sources.content_hash IS DISTINCT FROM EXCLUDED.content_hash OR ulugbek_language_corpus_sources.language IS DISTINCT FROM EXCLUDED.language OR ulugbek_language_corpus_sources.source_agent IS DISTINCT FROM EXCLUDED.source_agent OR ulugbek_language_corpus_sources.quality IS DISTINCT FROM EXCLUDED.quality OR ulugbek_language_corpus_sources.author IS DISTINCT FROM EXCLUDED.author OR ulugbek_language_corpus_sources.license IS DISTINCT FROM EXCLUDED.license OR ulugbek_language_corpus_sources.license_url IS DISTINCT FROM EXCLUDED.license_url OR ulugbek_language_corpus_sources.attribution IS DISTINCT FROM EXCLUDED.attribution THEN EXCLUDED.review_status ELSE ulugbek_language_corpus_sources.review_status END,training_scope=CASE WHEN ulugbek_language_corpus_sources.content_hash IS DISTINCT FROM EXCLUDED.content_hash OR ulugbek_language_corpus_sources.language IS DISTINCT FROM EXCLUDED.language OR ulugbek_language_corpus_sources.source_agent IS DISTINCT FROM EXCLUDED.source_agent OR ulugbek_language_corpus_sources.quality IS DISTINCT FROM EXCLUDED.quality OR ulugbek_language_corpus_sources.author IS DISTINCT FROM EXCLUDED.author OR ulugbek_language_corpus_sources.license IS DISTINCT FROM EXCLUDED.license OR ulugbek_language_corpus_sources.license_url IS DISTINCT FROM EXCLUDED.license_url OR ulugbek_language_corpus_sources.attribution IS DISTINCT FROM EXCLUDED.attribution THEN EXCLUDED.training_scope ELSE ulugbek_language_corpus_sources.training_scope END,factual_use_allowed=CASE WHEN ulugbek_language_corpus_sources.content_hash IS DISTINCT FROM EXCLUDED.content_hash OR ulugbek_language_corpus_sources.language IS DISTINCT FROM EXCLUDED.language OR ulugbek_language_corpus_sources.source_agent IS DISTINCT FROM EXCLUDED.source_agent OR ulugbek_language_corpus_sources.quality IS DISTINCT FROM EXCLUDED.quality OR ulugbek_language_corpus_sources.author IS DISTINCT FROM EXCLUDED.author OR ulugbek_language_corpus_sources.license IS DISTINCT FROM EXCLUDED.license OR ulugbek_language_corpus_sources.license_url IS DISTINCT FROM EXCLUDED.license_url OR ulugbek_language_corpus_sources.attribution IS DISTINCT FROM EXCLUDED.attribution THEN EXCLUDED.factual_use_allowed ELSE ulugbek_language_corpus_sources.factual_use_allowed END,updated_at=NOW() RETURNING source_id,(xmax = 0) AS inserted",
        [sourceId,source,String(entry.title || "Nomsiz manba").slice(0,300),language,content,contentHash,String(entry.author || "").slice(0,200),String(entry.license || "").slice(0,300),String(entry.licenseUrl || "").slice(0,1000),String(entry.attribution || entry.author || "").slice(0,200),String(entry.agent || "").slice(0,120),String(entry.quality || "").slice(0,120),String(entry.status || "pending-review").slice(0,40),String(entry.trainingScope || "language-patterns-only").slice(0,80),entry.factualUseAllowed === true,collectedAt]
      );
      const persistedSourceId = sourceResult.rows[0].source_id;
      if (sourceResult.rows[0].inserted) sourcesInserted++;
      await client.query("DELETE FROM ulugbek_language_sentence_sources WHERE source_id=$1", [persistedSourceId]);
      for (const sentence of splitSentences(content)) {
        const sentenceHash = sha(language + "\n" + normalize(sentence));
        const tokenCount = (sentence.match(/[\p{L}\p{N}]+/gu) || []).length;
        const inserted = await client.query("INSERT INTO ulugbek_language_corpus_sentences(sentence_hash,language,sentence_text,token_count) VALUES ($1,$2,$3,$4) ON CONFLICT (sentence_hash) DO NOTHING RETURNING sentence_hash", [sentenceHash,language,sentence,tokenCount]);
        if (inserted.rowCount) sentencesInserted++;
        const link = await client.query("INSERT INTO ulugbek_language_sentence_sources(sentence_hash,source_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [sentenceHash,persistedSourceId]);
        linksInserted += link.rowCount;
      }
    }
    await client.query("DELETE FROM ulugbek_language_corpus_sentences s WHERE NOT EXISTS (SELECT 1 FROM ulugbek_language_sentence_sources ss WHERE ss.sentence_hash=s.sentence_hash)");
    await client.query("COMMIT");
    lastError = null;
    return { ok: true, sourcesInserted, sentencesInserted, provenanceLinksInserted: linksInserted };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    lastError = String(error.message || error).slice(0,180);
    throw error;
  } finally { client.release(); }
}
async function loadEntries() {
  await ensureSchema();
  const result = await getPool().query("SELECT title,source_url AS source,language,content,author,license,license_url AS \"licenseUrl\",attribution,source_agent AS agent,quality,review_status AS status,training_scope AS \"trainingScope\",factual_use_allowed AS \"factualUseAllowed\",collected_at AS \"createdAt\" FROM ulugbek_language_corpus_sources ORDER BY collected_at ASC,source_url ASC");
  return result.rows;
}
async function saveModel(model) {
  await ensureSchema();
  await getPool().query("INSERT INTO ulugbek_language_model_state(model_key,model_json,updated_at) VALUES ('main',$1::jsonb,NOW()) ON CONFLICT (model_key) DO UPDATE SET model_json=EXCLUDED.model_json,updated_at=NOW()", [JSON.stringify(model)]);
  return true;
}
async function loadModel() {
  await ensureSchema();
  const result = await getPool().query("SELECT model_json FROM ulugbek_language_model_state WHERE model_key='main'");
  return result.rows[0]?.model_json || null;
}
async function searchApproved(query, limit = 6) {
  await ensureSchema();
  const safeLimit = Math.max(1,Math.min(Number(limit) || 6,12));
  const result = await getPool().query("SELECT title,source_url AS source,language,author,license,license_url AS \"licenseUrl\",attribution,content,ts_rank(to_tsvector('simple',coalesce(title,'') || ' ' || content),websearch_to_tsquery('simple',$1)) AS score,updated_at AS \"updatedAt\" FROM ulugbek_language_corpus_sources WHERE review_status='approved' AND factual_use_allowed=TRUE AND to_tsvector('simple',coalesce(title,'') || ' ' || content) @@ websearch_to_tsquery('simple',$1) ORDER BY score DESC,updated_at DESC LIMIT $2", [String(query || "").trim().slice(0,1000),safeLimit]);
  return result.rows;
}
async function listPendingSources(limit=20) {
  await ensureSchema();
  const safeLimit=Math.max(1,Math.min(50,Number(limit)||20));
  const result=await getPool().query('SELECT source_id AS "sourceId",title,source_url AS source,language,content,author,license,license_url AS "licenseUrl",attribution,collected_at AS "collectedAt" FROM ulugbek_language_corpus_sources WHERE review_status=\'pending-review\' AND source_agent=\'AutonomousWikipediaArticleCorpusAgent\' ORDER BY collected_at DESC LIMIT $1',[safeLimit]);
  return result.rows;
}
async function reviewSource(sourceId,decision) {
  if(typeof sourceId!=="string"||!/^[a-f0-9]{64}$/i.test(sourceId))throw new Error("Manba identifikatori noto‘g‘ri.");
  if(!["approve","reject"].includes(decision))throw new Error("Qaror approve yoki reject bo‘lishi kerak.");
  await ensureSchema();
  const approved=decision==="approve";
  const sql=approved
    ? "UPDATE ulugbek_language_corpus_sources SET review_status='approved',factual_use_allowed=TRUE,training_scope='factual-retrieval-and-language-patterns',updated_at=NOW() WHERE source_id=$1 AND source_agent='AutonomousWikipediaArticleCorpusAgent' AND review_status='pending-review' AND source_url ~ '^https://([a-z]{2,3})\\.wikipedia\\.org/wiki/' AND license_url ~ 'creativecommons\\.org/licenses/by-sa/(3\\.0|4\\.0)' AND COALESCE(author,'')<>'' AND COALESCE(attribution,'')<>'' RETURNING source_id AS \"sourceId\",title,source_url AS source,language,author,license,license_url AS \"licenseUrl\",review_status AS status,factual_use_allowed AS \"factualUseAllowed\""
    : "UPDATE ulugbek_language_corpus_sources SET review_status='rejected',factual_use_allowed=FALSE,training_scope='language-patterns-only',updated_at=NOW() WHERE source_id=$1 AND source_agent='AutonomousWikipediaArticleCorpusAgent' AND review_status='pending-review' RETURNING source_id AS \"sourceId\",title,source_url AS source,language,author,license,license_url AS \"licenseUrl\",review_status AS status,factual_use_allowed AS \"factualUseAllowed\"";
  const result=await getPool().query(sql,[sourceId]);
  if(!result.rows.length)throw new Error("Manba topilmadi yoki litsenziya/attribution shartlariga mos emas.");
  return result.rows[0];
}
async function status() {
  if (!DATABASE_URL) return { configured:false,ready:false,error:"ULUGBEK_DATABASE_URL sozlanmagan." };
  try {
    await ensureSchema();
    const result = await getPool().query("SELECT (SELECT COUNT(*) FROM ulugbek_language_corpus_sources)::bigint AS sources,(SELECT COUNT(*) FROM ulugbek_language_corpus_sentences)::bigint AS unique_sentences,(SELECT COUNT(*) FROM ulugbek_language_sentence_sources)::bigint AS provenance_links,(SELECT COUNT(*) FROM ulugbek_language_model_state)::bigint AS saved_models,(SELECT COUNT(*) FROM ulugbek_language_corpus_sources WHERE review_status='pending-review')::bigint AS pending_review_sources,(SELECT COUNT(*) FROM ulugbek_language_corpus_sources WHERE review_status='pending-review' AND source_agent='AutonomousWikipediaArticleCorpusAgent')::bigint AS pending_factual_review_sources,(SELECT COUNT(*) FROM ulugbek_language_corpus_sources WHERE review_status='approved' AND factual_use_allowed=TRUE)::bigint AS approved_factual_sources");
    const byLanguage = await getPool().query("SELECT language,COUNT(*)::bigint AS sources FROM ulugbek_language_corpus_sources GROUP BY language ORDER BY language");
    return { configured:true,ready:true,storage:"neon-postgresql",...Object.fromEntries(Object.entries(result.rows[0]).map(([k,v])=>[k,Number(v)])),byLanguage:byLanguage.rows.map(r=>({language:r.language,sources:Number(r.sources)})),deduplication:"sha256(language + normalized sentence)",factualSearchPolicy:"approved-and-explicitly-factual-only",error:null };
  } catch(error) { return { configured:true,ready:false,storage:"neon-postgresql",error:String(error.message || error).slice(0,180) }; }
}
module.exports = { isConfigured:()=>Boolean(DATABASE_URL),ensureSchema,persistEntries,loadEntries,saveModel,loadModel,searchApproved,status,listPendingSources,reviewSource,splitSentences,normalize };
