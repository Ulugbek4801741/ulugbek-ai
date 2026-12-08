"use strict";

const knowledgeStore=require("./knowledge-store");
const languageCorpusStore=require("./language-corpus-store");
const { solveFiveNodeCycle } = require("./five-node-cycle-solver");
const { solveFiveLetterArithmeticPuzzle } = require("./five-letter-arithmetic-puzzle");

function extractOriginalTask(prompt) {
  const value = String(prompt || "").trim();
  const match = value.match(/Foydalanuvchi topshirig'i:\s*([\s\S]*)$/i);
  return (match ? match[1] : value).trim().slice(0, 4000);
}

function createChatAgentAnswer(options = {}) {
  const singleAgent = options.singleAgent;
  const loadNativeBrain = typeof options.loadNativeBrain === "function"
    ? options.loadNativeBrain
    : () => require("../lab-learning-worker");

  const searchKnowledge=options.searchKnowledge||knowledgeStore.search;
  const searchApprovedKnowledge=options.searchApprovedKnowledge||languageCorpusStore.searchApproved;
  return async function answerForChat(prompt, entries = [], context = null) {
    const task=extractOriginalTask(prompt);
    if(!task)return null;
    const arithmeticPuzzle = solveFiveLetterArithmeticPuzzle(task);
    if (arithmeticPuzzle) return { ...arithmeticPuzzle, knowledgeSources: [], provider: "local-constraint-solver" };
    const deterministic = solveFiveNodeCycle(task);
    if (deterministic) return { ...deterministic, knowledgeSources: [], provider: "local-constraint-solver" };
    let retrieved=[];
    try{
      const [stored,approved]=await Promise.all([
        Promise.resolve().then(()=>searchKnowledge(task,4)).catch(()=>[]),
        Promise.resolve().then(()=>searchApprovedKnowledge(task,4)).catch(()=>[])
      ]);
      const seen=new Set();
      for(const item of [...(Array.isArray(stored)?stored:[]),...(Array.isArray(approved)?approved:[])]){
        const key=String(item.source||item.documentId||item.title||"");
        if(!key||seen.has(key))continue;
        seen.add(key);retrieved.push(item);
        if(retrieved.length>=6)break;
      }
    }catch(_){}
    const enrichedEntries=[...(Array.isArray(entries)?entries:[]),...retrieved];
    const sourceEvidence=retrieved.map(item=>({
      title:String(item.title||"Saqlangan bilim").slice(0,220),
      source:String(item.source||"").slice(0,1200),
      language:String(item.language||"auto"),
      author:String(item.author||item.attribution||"").slice(0,200),
      license:String(item.license||"").slice(0,200),
      licenseUrl:String(item.licenseUrl||"").slice(0,1000),
      score:Number(item.score||item.languageScore||0)
    })).filter(item=>item.source);
    const enrichedContext=context&&typeof context==="object"
      ? {...context,knowledgeEvidence:sourceEvidence}
      : {originalContext:context,knowledgeEvidence:sourceEvidence};
    if (singleAgent && typeof singleAgent.answer === "function") {
      try {
        const hosted = await singleAgent.answer(prompt, enrichedEntries, enrichedContext);
        if (hosted && typeof hosted.reply === "string" && hosted.reply.trim())
          return {...hosted,knowledgeSources:sourceEvidence};
      } catch (_) {
        // A hosted model outage must not prevent the native fallback from answering.
      }
    }
    try {
      const nativeBrain = loadNativeBrain();
      if (!nativeBrain || typeof nativeBrain.buildLocalReply !== "function") return null;
      const local = nativeBrain.buildLocalReply(task, enrichedEntries, enrichedContext);
      return local && local.reasoning && local.reasoning.answerable === true &&
        typeof local.reply === "string" && local.reply.trim() ? {...local,knowledgeSources:sourceEvidence} : null;
    } catch (_) {
      return null;
    }
  };
}

module.exports = { extractOriginalTask, createChatAgentAnswer };
