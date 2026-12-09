"use strict";
(() => {
  const $ = selector => document.querySelector(selector);
  const api = (window.ULUGBEK_API_BASE_URL || window.location.origin).replace(/\/$/, "") + "/api/social";
  const TOKEN_KEY = "ulugbek-account-token";
  const LEGACY_TOKEN_KEY = "ulugbek-vizor-token";
  let token = localStorage.getItem(TOKEN_KEY) || localStorage.getItem(LEGACY_TOKEN_KEY) || "";
  let currentUser = null;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[char]);
  const toast = message => {
    const node = $("#toast");
    node.textContent = message;
    node.classList.add("show");
    setTimeout(() => node.classList.remove("show"), 2800);
  };
  const loginUrl = "/?account=login&next=%2Fsocial.html";
  async function req(path, options = {}) {
    const response = await fetch(api + path, {
      ...options,
      headers: {
        "Content-Type":"application/json",
        ...(token ? { Authorization:"Bearer " + token } : {}),
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({ error:"Server javobi o‘qilmadi." }));
    if (!response.ok) {
      const error = new Error(data.error || "So‘rov bajarilmadi.");
      error.status = response.status;
      throw error;
    }
    return data;
  }
  function show() {
    $("#community").hidden = false;
    posts();
    myPosts();
    groups();
  }
  async function init() {
    try {
      const status = await req("/status");
      $("#status").textContent = status.features.guestSessions ? "Server ulangan · Mehmon rejimi" : "Sessiya xizmati sozlanmagan";
      $("#file-note").textContent = status.storage.warning;
      if (token) {
        try { const me = await req("/me"); currentUser = me.user; show(); return; }
        catch (error) {
          if (error.status !== 401) throw error;
          localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(LEGACY_TOKEN_KEY); token = "";
        }
      }
      const guest = await req("/guest-session", { method:"POST", body:"{}" });
      token = guest.token;
      currentUser = guest.user;
      localStorage.setItem(TOKEN_KEY, token);
      show();
      toast("Mehmon sifatida kirdingiz: @" + guest.user.username);
    } catch (error) {
      $("#status").textContent = "Server bilan aloqa yo‘q";
      $("#community").hidden = false; toast(error.message);
    }
  }
  $("#logout").textContent = "Bosh sahifa";
  $("#logout").onclick = () => { window.location.href = "/"; };
  async function posts() {
    try {
      const data = await req("/posts");
      $("#posts").innerHTML = data.posts.length ? data.posts.map(post =>
        '<article class="post" data-id="' + esc(post.id) + '">' +
          '<div class="post-head"><b>' + esc(post.author.displayName) + ' · @' + esc(post.author.username) + '</b>' +
          '<span>' + new Date(post.createdAt).toLocaleString("uz-UZ") + '</span></div>' +
          '<p>' + esc(post.text) + '</p>' +
          (post.mediaUrl ? (/\.(mp4|webm)$/i.test(post.mediaUrl)
            ? '<video controls src="' + esc(post.mediaUrl) + '"></video>'
            : /\.(ogg|mp3)$/i.test(post.mediaUrl) ? '<audio controls src="' + esc(post.mediaUrl) + '"></audio>'
            : '<img loading="lazy" src="' + esc(post.mediaUrl) + '" alt="Post rasmi">') : "") +
          '<div class="actions"><button data-like="' + esc(post.id) + '">♡ ' + post.likes + '</button>' +
          '<a class="call-link" target="_blank" rel="noopener noreferrer" href="https://meet.jit.si/ULUGBEK-post-' + esc(post.id) + '">📹 Video chat</a>' +
          '<a class="call-link" target="_blank" rel="noopener noreferrer" href="https://meet.jit.si/ULUGBEK-post-' + esc(post.id) + '#config.disableVideo=true">🎙️ Ovozli chat</a>' +
          '<span class="hint">' + post.comments.length + ' izoh</span></div>' +
          '<div>' + post.comments.map(comment => '<div class="comment"><b>@' +
            esc(comment.username) + '</b> ' + esc(comment.text) + '</div>').join("") + '</div>' +
          '<form class="comment-form" data-comment="' + esc(post.id) + '">' +
          '<input name="text" placeholder="Izoh yozing…" required><button class="secondary">Yuborish</button></form></article>'
      ).join("") : '<div class="panel hint">Hozircha post yo‘q. Birinchi postni siz joylang.</div>';
      $("#posts").querySelectorAll("[data-like]").forEach(button => button.onclick = async () => {
        try { await req("/posts/" + button.dataset.like + "/like", { method:"POST", body:"{}" }); posts(); }
        catch (error) { toast(error.message); }
      });
      $("#posts").querySelectorAll("[data-comment]").forEach(form => form.onsubmit = async event => {
        event.preventDefault();
        try {
          await req("/posts/" + form.dataset.comment + "/comments", {
            method:"POST", body:JSON.stringify({ text:new FormData(form).get("text") })
          });
          posts();
        } catch (error) { toast(error.message); }
      });
    } catch (error) { toast(error.message); }
  }
  async function myPosts() {
    try {
      const data = await req("/my-posts");
      $("#my-posts").innerHTML = data.posts.length ? data.posts.map(post =>
        '<article class="post"><div class="post-head"><b>' + (post.visibility === "public" ? "Ommaviy post" : "Shaxsiy post") + '</b><span>' +
        new Date(post.createdAt).toLocaleString("uz-UZ") + '</span></div><p>' + esc(post.text) + '</p><small class="hint">' +
        post.comments + ' izoh · ' + post.likes + ' yoqtirish</small></article>'
      ).join("") : '<div class="panel hint">Sizda hali post yo‘q.</div>';
    } catch (error) { $("#my-posts").textContent = error.message; }
  }
  $("#my-posts-refresh").onclick = myPosts;
  $("#post-form").onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const file = $("#media").files[0] || $("#voice-file").files[0];
    const text = new FormData(form).get("text");
    try {
      let mediaUrl = "";
      if (file) {
        if (file.size > 8 * 1024 * 1024) throw new Error("Fayl 8 MB dan katta.");
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        mediaUrl = (await req("/media", { method:"POST", body:JSON.stringify({ dataUrl }) })).mediaUrl;
      }
      const visibility = new FormData(form).get("visibility") === "public" ? "public" : "private";
      await req("/posts", { method:"POST", body:JSON.stringify({ text, mediaUrl, visibility }) });
      form.reset(); posts(); myPosts(); toast(visibility === "public" ? "Post ommaga joylandi." : "Post shaxsiy saqlandi.");
    } catch (error) { toast(error.message); }
  };
  $("#message-form").onsubmit = async event => {
    event.preventDefault();
    try {
      await req("/messages", { method:"POST", body:JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) });
      event.currentTarget.reset(); toast("Xabar yuborildi.");
    } catch (error) { toast(error.message); }
  };
  $("#group-form").onsubmit = async event => {
    event.preventDefault();
    try {
      await req("/groups", { method:"POST", body:JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) });
      event.currentTarget.reset(); groups(); toast("Guruh yaratildi.");
    } catch (error) { toast(error.message); }
  };
  async function groups() {
    try {
      const data = await req("/groups");
      $("#groups").innerHTML = data.groups.length ? data.groups.map(group =>
        '<div class="group"><b>' + esc(group.name) + '</b><br><span class="hint">' +
        esc(group.description) + ' · ' + group.members + ' a’zo</span><button class="secondary" data-join="' + esc(group.id) + '">Guruhga qo‘shilish</button></div>'
      ).join("") : '<span class="hint">Hozircha guruh yo‘q.</span>';
      $("#groups").querySelectorAll("[data-join]").forEach(button => button.onclick = async () => {
        try { await req("/groups/" + button.dataset.join + "/join", { method:"POST", body:"{}" }); groups(); toast("Guruhga qo‘shildingiz."); }
        catch (error) { toast(error.message); }
      });
    } catch (error) { $("#groups").textContent = error.message; }
  }
  $("#refresh").onclick = posts;
  $("#voice-file").onchange = () => { if ($("#voice-file").files[0]) $("#media").value = ""; };
  $("#messages-load").onclick = async () => {
    const username = $("#messages-user").value.trim().replace(/^@/, "");
    if (!username) return toast("Login kiriting.");
    try {
      const data = await req("/messages/" + encodeURIComponent(username));
      $("#messages-list").innerHTML = data.messages.length ? data.messages.map(m => '<div class="comment"><b>@' + esc(m.fromUsername) + '</b> ' + esc(m.text) + '<small> · ' + new Date(m.createdAt).toLocaleString("uz-UZ") + '</small></div>').join("") : '<span class="hint">Bu suhbatda hali xabar yo‘q.</span>';
    } catch (error) { $("#messages-list").textContent = error.message; }
  };
  init();
})();