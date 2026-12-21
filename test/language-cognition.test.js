"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const os=require("node:os");
const path=require("node:path");
const {createLanguageCognition,tokenize,trustedSource}=require("../modules/language-cognition");

function sampleText(){
 return Array.from({length:18},(_,i)=>[
  "Til moduli mustaqil ravishda o‘rganadi va yangi so‘zlarni tahlil qiladi, misol "+i+".",
  "Til moduli grammatik qoidalarni o‘rganadi va so‘zlar orasidagi bog‘lanishni kuzatadi.",
  "Har bir mashq raqami "+i+" yangi bilimni tekshiradi."
 ].join(" ")).join(" ");
}
async function temporaryEngine(t){
 const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),"ulugbek-language-"));
 const engine=createLanguageCognition({dataDir});
 t.after(async()=>fs.rm(dataDir,{recursive:true,force:true}));
 return engine;
}

test("tokenizer preserves Uzbek letters and apostrophe words",()=>{
 const tokens=tokenize("O‘zbekiston tili, o‘rganish va tafakkur!");
 assert.ok(tokens.includes("o'zbekiston"));
 assert.ok(tokens.includes("tafakkur"));
 assert.ok(tokens.includes("o'rganish"));
});
test("public HTTPS sources are accepted and local sources are rejected",async t=>{
 const engine=await temporaryEngine(t);
 assert.equal(trustedSource("https://uz.wikipedia.org/wiki/O%27zbek_tili"),true);
 assert.equal(trustedSource("https://example.org/docs/uzbek-language"),true);
 assert.equal(trustedSource("http://example.org/wiki/Ozbek_tili"),false);
 assert.equal(trustedSource("https://127.0.0.1/wiki/Ozbek_tili"),false);
 assert.equal(trustedSource("https://localhost/wiki/Ozbek_tili"),false);
 const result=await engine.trainFromEntries([
  {title:"Til",content:sampleText(),source:"https://uz.wikipedia.org/wiki/Til",language:"uz",status:"approved"},
  {title:"Private",content:sampleText(),source:"https://127.0.0.1/wiki/Til",language:"uz",status:"approved"}
 ]);
 assert.equal(result.addedSources,1);
 assert.equal(result.corpusSources,1);
 assert.equal(engine.status().factualAutoApproval,false);
});
test("pending review knowledge is excluded from autonomous language training",async t=>{
 const engine=await temporaryEngine(t);
 const result=await engine.trainFromEntries([
  {title:"Unreviewed",content:sampleText(),source:"https://example.org/unreviewed-language",language:"uz",status:"pending-review"}
 ]);
 assert.equal(result.addedSources,0);
 assert.equal(result.corpusSources,0);
 assert.equal(engine.status().modelTrained,false);
});

test("independent language model learns local n-grams and predicts next words",async t=>{
 const engine=await temporaryEngine(t);
 const result=await engine.trainFromEntries([
  {title:"O‘zbek tili",content:sampleText(),source:"https://uz.wikipedia.org/wiki/O%27zbek_tili",language:"uz",status:"approved"}
 ]);
 assert.equal(result.neuralWeightsTrained,false);
 assert.ok(result.sentences>=15);
 const status=engine.status();
 assert.equal(status.modelType,"local-word-ngram-language-model");
 assert.ok(status.languages.uz.vocabularySize>5);
 assert.ok(status.languages.uz.tokenCount>100);
 assert.ok(status.languages.uz.predictionReady);
 assert.ok(engine.suggestNextWords("til moduli","uz").some(item=>item.word==="mustaqil"));
});
test("language cognition identifies intent, concepts and a step-by-step reasoning plan",()=>{
 const engine=createLanguageCognition({dataDir:path.join(os.tmpdir(),"ulugbek-language-empty-"+process.pid)});
 const result=engine.analyze("Bu kodni tushuntirib ber, iltimos.");
 assert.equal(result.intent,"explain");
 assert.ok(result.concepts.includes("kodni")||result.concepts.includes("kod"));
 assert.ok(result.plan.steps.some(step=>step.includes("tilini")));
});
test("learned language scoring ranks relevant evidence and survives restart",async t=>{
 const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),"ulugbek-language-persist-"));
 t.after(async()=>fs.rm(dataDir,{recursive:true,force:true}));
 const first=createLanguageCognition({dataDir});
 await first.trainFromEntries([{title:"Til",content:sampleText(),source:"https://uz.wikipedia.org/wiki/Til",language:"uz",status:"approved"}]);
 const ranked=first.rankEvidence("til moduli grammatikasi",[
  {title:"Boshqa mavzu",content:"Daraxtlar va ob-havo haqida umumiy ma’lumot."},
  {title:"Til moduli",content:"Til moduli grammatik qoidalarni o‘rganadi va tahlil qiladi."}
 ]);
 assert.equal(ranked[0].title,"Til moduli");
 const second=createLanguageCognition({dataDir});
 await second.initialize();
 assert.equal(second.status().corpusSources,1);
 assert.equal(second.status().languages.uz.predictionReady,true);
});

test("language module can train from a general public HTTPS website", async t => {
 const engine=await temporaryEngine(t);
 const result=await engine.trainFromEntries([
  {title:"Ochiq til manbasi",content:sampleText(),source:"https://example.org/open-language-page",language:"uz",status:"approved"}
 ]);
 assert.equal(result.addedSources,1);
 assert.equal(engine.status().corpusSources,1);
 assert.ok(engine.status().languages.uz.predictionReady);
});

test("autonomous crawler candidates train language patterns without factual approval",async t=>{
 const engine=await temporaryEngine(t);
 const result=await engine.trainFromEntries([
  {title:"O‘zbek tilidagi ochiq matn",content:sampleText(),source:"https://uz.wikipedia.org/wiki/Ozbek_tili",
   language:"uz",status:"pending-review",agent:"AutonomousOpenWebResearchAgent",quality:"public-web-page-unverified"}
 ]);
 assert.equal(result.addedSources,1);
 assert.equal(engine.status().corpusSources,1);
 assert.equal(engine.status().factualAutoApproval,false);
 assert.equal(engine.status().unreviewedTextUsedOnlyForLanguagePatterns,true);
});


test("ZIP training provenance is accepted only from the dedicated ZIP importer", () => {
 const local="user://zip/abc123/uzbek.txt";
 assert.equal(trustedSource(local,{agent:"ZipLanguageTrainingAgent",quality:"zip-language-training-corpus"}),true);
 assert.equal(trustedSource(local,{agent:"OtherAgent",quality:"zip-language-training-corpus"}),false);
});


test("multilingual corpus deduplicates repeated sentences and prioritizes Uzbek at 85/10/5 training shares",async t=>{
 const engine=await temporaryEngine(t);
 const uz=Array.from({length:60},(_,i)=>"O‘zbek tili yangi gap va misol orqali o‘rganiladi "+i+".").join(" ");
 const en=Array.from({length:60},(_,i)=>"English language learning uses a distinct example sentence "+i+".").join(" ");
 const ru=Array.from({length:60},(_,i)=>"Русский язык изучается на отдельном примере предложения номер "+i+".").join(" ");
 const entries=[
  {title:"Uzbek",content:uz,source:"https://example.org/uz",language:"uz",status:"pending-review",agent:"AutonomousLanguageCorpusAgent",quality:"open-language-corpus-sentence-unverified"},
  {title:"Uzbek duplicate source",content:uz,source:"https://example.org/uz-copy",language:"uz",status:"pending-review",agent:"AutonomousLanguageCorpusAgent",quality:"open-language-corpus-sentence-unverified"},
  {title:"English",content:en,source:"https://example.org/en",language:"en",status:"pending-review",agent:"AutonomousLanguageCorpusAgent",quality:"open-language-corpus-sentence-unverified"},
  {title:"Russian",content:ru,source:"https://example.org/ru",language:"ru",status:"pending-review",agent:"AutonomousLanguageCorpusAgent",quality:"open-language-corpus-sentence-unverified"}
 ];
 const result=await engine.trainFromEntries(entries);
 assert.equal(result.corpusSources,4);
 assert.equal(result.sentences,180);
 assert.deepEqual(result.trainingDistribution.actual,{uz:85,en:10,ru:5});
 assert.equal(result.trainingSentences,100);
 assert.equal(result.neuralWeightsTrained,false);
});

test("administrator review decisions update or remove cached training sources",async t=>{
 const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),"ulugbek-review-sync-"));
 const engine=createLanguageCognition({dataDir});
 t.after(async()=>fs.rm(dataDir,{recursive:true,force:true}));
 const entry={title:"Reviewed Wikipedia page",content:Array.from({length:18},(_,i)=>"English language corpus review test sentence number "+i+" checks source metadata and learning patterns.").join(" "),source:"https://en.wikipedia.org/wiki/Review_test",language:"en",agent:"AutonomousWikipediaArticleCorpusAgent",quality:"open-wikipedia-article-html-unverified",status:"pending-review"};
 await engine.trainFromEntries([entry]);
 let corpus=JSON.parse(await fs.readFile(path.join(dataDir,"language-cognition-corpus.json"),"utf8"));
 assert.equal(corpus.length,1);
 assert.equal(corpus[0].sourceReviewStatus,"pending-review");
 await engine.trainFromEntries([{...entry,status:"approved"}]);
 corpus=JSON.parse(await fs.readFile(path.join(dataDir,"language-cognition-corpus.json"),"utf8"));
 assert.equal(corpus.length,1);
 assert.equal(corpus[0].sourceReviewStatus,"approved");
 await engine.trainFromEntries([{...entry,status:"rejected"}]);
 corpus=JSON.parse(await fs.readFile(path.join(dataDir,"language-cognition-corpus.json"),"utf8"));
 assert.equal(corpus.length,0);
 assert.equal(engine.status().corpusSources,0);
});
