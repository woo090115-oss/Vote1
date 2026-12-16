import * as api from "./data.js?v=1216c";
import { ELECTION } from "./election.js?v=1216c";

const main = document.getElementById("main");

if (api.isPreview) {
  const b = document.getElementById("banner");
  b.hidden = false;
  b.textContent = "미리보기예요. 샘플 데이터로 동작하고, 새로고침하면 처음 상태로 돌아가요.";
}

/* ---------- 후보 페이지 크기 제한 (firestore.rules의 숫자와 같아야 해요) ---------- */
const LIM = { img: 300000, maxImgs: 6, note: 1000, name: 20, slogan: 60, blocks: 8000, maxBlocks: 24, h: 40, p: 1000, q: 120, item: 100, items: 10, url: 400, cap: 60 };
const THEMES = { plain: "기본", dark: "어두운 머리", line: "굵은 테두리", center: "가운데 정렬" };

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (n) => n.trim().replace(/\s+/g, "").replace(/\//g, "");
const isHttp = (u) => /^https?:\/\/\S+$/i.test(u);
const ERR_ICON = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><rect x="11" y="6.5" width="2" height="7" fill="currentColor"/><rect x="11" y="16" width="2" height="2.4" fill="currentColor"/></svg>`;

// 새 후보 페이지에 처음 들어가는 틀 (빈 블록은 저장할 때 빠져요)
const EMPTY_PAGE = { slogan: "", theme: "plain", blocks: JSON.stringify([
  { t: "h", text: "소개" }, { t: "p", text: "" }, { t: "list", title: "공약", items: [] },
]) };

/* 블록: 후보 페이지 내용은 블록 목록을 JSON 글자로 저장해요 */
const BT = {
  h: "제목", p: "글", box: "강조 상자", q: "큰 글씨 한마디",
  list: "공약 카드", img: "사진", hr: "구분선",
};
function parseBlocks(s) {
  let a;
  try { a = JSON.parse(s || "[]"); } catch (e) { return []; }
  if (!Array.isArray(a)) return [];
  return a.filter((b) => b && typeof b === "object" && b.t in BT).map((b) => ({
    t: b.t,
    text: typeof b.text === "string" ? b.text : "",
    title: typeof b.title === "string" ? b.title : "",
    items: Array.isArray(b.items) ? b.items.filter((x) => typeof x === "string") : [],
    id: typeof b.id === "string" ? b.id : "",
    cap: typeof b.cap === "string" ? b.cap : "",
  }));
}

let user = null;
let adminOn = false;      // "admin" 코드를 입력했는지
let adminTab = "status";  // status | cands | members
let busy = false;         // 회원가입 중에는 로그인 상태 변화로 화면을 다시 그리지 않음
let navToken = 0;         // 화면 전환 중 이전 요청 결과를 버리기 위한 번호

api.onAuth((u) => {
  user = u;
  if (!busy && (location.hash === "#admin" || location.hash === "#join")) route();
});

/* ---------- 라우팅 ---------- */
async function route() {
  const t = ++navToken;
  const h = location.hash.slice(1);
  if (h === "admin") { viewAdmin(); window.scrollTo(0, 0); return; }
  if (h === "join") { viewJoin(); window.scrollTo(0, 0); return; }

  main.innerHTML = titleCard() + `<section class="card"><p class="mute" style="margin:0">불러오는 중...</p></section>`;
  let modes, cands = [];
  try {
    modes = await api.getModes();
    if (modes.voting) cands = await api.getCandidates();
  } catch (e) {
    main.innerHTML = titleCard() + `<section class="card"><div class="msg">서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.</div></section>` + foot();
    return;
  }
  if (t !== navToken) return;

  if (!modes.voting) {
    // 입후보 모드만 켜져 있으면 첫 화면이 곧 회원가입/로그인 화면
    if (modes.registration) { viewJoin(true); window.scrollTo(0, 0); return; }
    main.innerHTML = titleCard() + `<section class="card"><p style="margin:0">지금은 투표 기간이 아니에요.</p></section>` + foot();
    return;
  }
  if (h === "vote" || !cands.length) viewVote(cands);
  else if (cands.some((c) => c.id === h)) viewCandidate(cands, h);
  else viewCandidate(cands, cands[0].id);
  window.scrollTo(0, 0);
}
addEventListener("hashchange", route);

/* ---------- 확인창 / 입력창 (브라우저 기본 대화상자 대신) ---------- */
function dialog(html, yesLabel, withInput) {
  return new Promise((resolve) => {
    const o = document.createElement("div");
    o.className = "ov";
    o.innerHTML = `<form class="dlg" role="dialog" aria-modal="true">
      <p>${html}</p>
      ${withInput ? `<input class="line wide" type="text" data-in autocomplete="off" aria-label="입력">` : ""}
      <div class="actions"><button type="button" class="plain" data-n>취소</button><button type="submit" class="primary">${esc(yesLabel)}</button></div>
    </form>`;
    document.body.append(o);
    const input = o.querySelector("[data-in]");
    (input || o.querySelector(".primary")).focus();
    const done = (v) => { o.remove(); resolve(v); };
    o.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); done(input ? input.value : true); });
    o.addEventListener("click", (e) => { if (e.target === o || e.target.hasAttribute("data-n")) done(input ? null : false); });
  });
}
const confirmDialog = (html, yes) => dialog(html, yes, false);

/* ---------- 공통 틀 ---------- */
function titleCard() {
  return `<section class="card title">
    <h1>${esc(ELECTION.title)}</h1>
    <p>${esc(ELECTION.intro)}</p>
    ${ELECTION.schedule ? `<p>${esc(ELECTION.schedule)}</p>` : ""}
    <p class="mute" style="margin:0">이름은 중복 투표를 막는 데만 쓰이고, 누구를 찍었는지는 저장되지 않아요. 제출하면 바꿀 수 없어요.</p>
  </section>`;
}
const foot = () => `<div class="foot"><a href="#admin">관리자 들어가기</a></div>`;
function tabs(cands, active) {
  const items = [...cands.map((c) => ({ h: c.id, t: c.name || "이름 없음" })), { h: "vote", t: "투표" }];
  return `<nav class="tabs" aria-label="페이지">${items
    .map((x) => `<a href="#${esc(x.h)}" ${x.h === active ? 'class="on" aria-current="page"' : ""}>${esc(x.t)}</a>`).join("")}</nav>`;
}
const shell = (cands, active, body) => (main.innerHTML = titleCard() + tabs(cands, active) + body + foot());

/* ---------- 후보 페이지 내용 ---------- */
function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return ""; } }
// **굵게** 만 지원. esc 먼저 하니까 태그는 못 넣어요.
const fmt = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");

/* 사진: 블록에는 사진 id만 있고, 실제 사진은 images 컬렉션에서 따로 불러와요 */
const imgCache = new Map();
const okImg = (d) => typeof d === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(d);
async function hydrateImages(root) {
  for (const el of root.querySelectorAll("img[data-img]:not([src])")) {
    const id = el.dataset.img;
    let d = imgCache.get(id);
    if (d === undefined) {
      d = api.getImage(id).catch(() => "");
      imgCache.set(id, d);
    }
    d = await d;
    imgCache.set(id, d);
    if (okImg(d)) el.src = d;
    else el.closest("figure")?.classList.add("noimg");
  }
}
// 화면이 바뀔 때마다 사진 자리를 채워요
let hyd = 0;
new MutationObserver(() => { cancelAnimationFrame(hyd); hyd = requestAnimationFrame(() => hydrateImages(document)); })
  .observe(document.getElementById("main"), { childList: true, subtree: true });

// 고른 사진을 줄여서 JPEG 글자(data URL)로 바꿔요. LIM.img 글자 안으로 맞춰요.
async function fileToDataUrl(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    let max = 1280, q = 0.82;
    for (let k = 0; k < 7; k++) {
      const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(img.naturalWidth * sc));
      cv.height = Math.max(1, Math.round(img.naturalHeight * sc));
      const g = cv.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
      g.drawImage(img, 0, 0, cv.width, cv.height);
      const out = cv.toDataURL("image/jpeg", q);
      if (out.length <= LIM.img) return out;
      max = Math.round(max * 0.8); q = Math.max(0.5, q - 0.08);
    }
    throw new Error("too-big");
  } finally { URL.revokeObjectURL(url); }
}

function renderBlock(b) {
  switch (b.t) {
    case "h": return b.text ? `<h3 class="bh">${fmt(b.text)}</h3>` : "";
    case "p": return b.text ? `<p class="bp">${fmt(b.text)}</p>` : "";
    case "box": return b.text ? `<div class="bbox">${fmt(b.text)}</div>` : "";
    case "q": return b.text ? `<p class="bq">${fmt(b.text)}</p>` : "";
    case "hr": return `<hr class="bhr">`;
    case "list": {
      const it = b.items.filter((x) => x.trim());
      if (!it.length) return "";
      return `<div class="blist">${b.title ? `<h3 class="bh">${fmt(b.title)}</h3>` : ""}<ol>${it.map((x) => `<li><span>${fmt(x)}</span></li>`).join("")}</ol></div>`;
    }
    case "img":
      if (!b.id) return "";
      return `<figure class="figimg"><img data-img="${esc(b.id)}" alt="${esc(b.cap || "사진")}">${b.cap ? `<figcaption class="mute">${esc(b.cap)}</figcaption>` : ""}</figure>`;
  }
  return "";
}

function candidateArticle(c, voteLink) {
  const theme = c.theme in THEMES ? c.theme : "plain";
  const body = parseBlocks(c.blocks).map(renderBlock).join("");
  return `<article class="card cand th-${theme}">
    <header class="ch"><h2>${esc(c.name)}</h2>${c.slogan ? `<p class="slogan">${esc(c.slogan)}</p>` : ""}</header>
    <div class="blocks">${body || `<p class="mute">아직 내용이 없어요.</p>`}</div>
    ${voteLink ? `<p style="margin:22px 0 0"><a href="#vote">투표하러 가기 →</a></p>` : ""}
  </article>`;
}
const viewCandidate = (cands, id) => shell(cands, id, candidateArticle(cands.find((x) => x.id === id), true));

/* ---------- 투표 페이지 (투표 모드가 켜져 있을 때만 여기까지 옴) ---------- */
function viewVote(cands) {
  if (!cands.length) return shell(cands, "vote", `<section class="card"><p style="margin:0">아직 등록된 후보가 없어요.</p></section>`);
  shell(cands, "vote", `<p class="mute" style="margin:0 2px">* 표시는 필수 질문임</p>
    <form id="vform" class="stack" novalidate style="gap:12px">
      <section class="card q" id="q-name">
        <label class="ql" for="vname">이름<span class="star">*</span></label>
        <input class="line" id="vname" placeholder="내 답변" autocomplete="off">
        <div class="qerr">${ERR_ICON}<span>필수 질문입니다.</span></div>
      </section>
      <section class="card q" id="q-cand">
        <div class="ql" id="cand-label">후보 선택<span class="star">*</span></div>
        <div role="radiogroup" aria-labelledby="cand-label">
          ${cands.map((c) => `<label class="radio"><input type="radio" name="cand" value="${esc(c.id)}"><span class="rn">${esc(c.name)}${c.slogan ? `<span class="rs">${esc(c.slogan)}</span>` : ""}</span></label>`).join("")}
        </div>
        <div class="qerr">${ERR_ICON}<span>필수 질문입니다.</span></div>
      </section>
      <div id="vmsg" role="status"></div>
      <div class="actions">
        <button type="submit" class="primary" id="vbtn">제출</button>
        <button type="button" class="link" id="vclear">양식 지우기</button>
      </div>
    </form>`);
  bindForm(cands);
}

function bindForm(cands) {
  const form = document.getElementById("vform");
  const qName = document.getElementById("q-name");
  const qCand = document.getElementById("q-cand");
  const msg = document.getElementById("vmsg");
  const btn = document.getElementById("vbtn");

  document.getElementById("vname").addEventListener("input", () => qName.classList.remove("invalid"));
  form.addEventListener("change", () => qCand.classList.remove("invalid"));
  document.getElementById("vclear").onclick = () => {
    form.reset();
    qName.classList.remove("invalid"); qCand.classList.remove("invalid");
    msg.innerHTML = "";
  };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    msg.innerHTML = "";
    const raw = document.getElementById("vname").value;
    const id = norm(raw);
    const pick = form.querySelector('input[name="cand"]:checked');
    qName.classList.toggle("invalid", !id);
    qCand.classList.toggle("invalid", !pick);
    if (!id || !pick) {
      (!id ? qName : qCand).scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const cand = cands.find((c) => c.id === pick.value);
    const ok = await confirmDialog(
      `<b>${esc(raw.trim())}</b>님, <b>${esc(cand.name)}</b>에게 투표할까요?<br><span class="mute">제출하면 바꿀 수 없어요.</span>`, "제출");
    if (!ok) return;
    btn.disabled = true;
    try {
      await api.submitVote(id, cand.id);
      shell(cands, "vote", `<section class="card"><b>응답이 기록되었습니다.</b><p class="mute" style="margin:6px 0 0">투표에 참여해 줘서 고마워요.</p></section>`);
      window.scrollTo(0, 0);
    } catch (err) {
      btn.disabled = false;
      msg.innerHTML = `<div class="msg">제출하지 못했어요. 명단에 없는 이름이거나, 이미 투표했거나, 투표 기간이 끝났을 수 있어요. 문제가 계속되면 이사진에게 말해 주세요.</div>`;
    }
  });
}

/* ---------- 후보 편집 폼 (후보자 본인과 관리자가 같이 씀) ---------- */
function blockEd(b) {
  const inp = (k, _max, ph, v) => `<input class="line wide" data-k="${k}" placeholder="${esc(ph)}" value="${esc(v)}">`;
  const ta = (k, _max, ph, v) => `<textarea class="line" data-k="${k}" placeholder="${esc(ph)}">${esc(v)}</textarea>`;
  let f = "";
  if (b.t === "h") f = inp("text", LIM.h, "제목 (예: 왜 출마했나요)", b.text);
  else if (b.t === "p") f = ta("text", LIM.p, "하고 싶은 말 (줄바꿈이 그대로 보여요)", b.text);
  else if (b.t === "box") f = ta("text", LIM.p, "눈에 띄게 보여줄 내용", b.text);
  else if (b.t === "q") f = ta("text", LIM.q, "크게 보여줄 한마디", b.text);
  else if (b.t === "list") f = inp("title", LIM.h, "제목 (예: 공약)", b.title) +
    ta("items", LIM.items * (LIM.item + 1), "한 줄에 하나씩", b.items.join("\n"));
  else if (b.t === "img") f = `<input type="hidden" data-k="id" value="${esc(b.id)}">
    <div class="imgpick">${b.id ? `<img data-img="${esc(b.id)}" alt="">` : `<span class="mute">아직 사진이 없어요</span>`}</div>
    <label class="plain sm filebtn">사진 고르기<input type="file" accept="image/*" data-file hidden></label>
    <span class="mute imgst" style="font-size:12px"></span>` + inp("cap", LIM.cap, "설명 (선택)", b.cap);
  else if (b.t === "hr") f = `<p class="mute" style="margin:0;font-size:12px">여기에 가로줄이 들어가요.</p>`;
  return `<div class="blk" data-t="${b.t}">
    <div class="between"><b class="btl">${esc(BT[b.t])}</b><span class="grp">
      <button type="button" class="plain sm" data-act="bup" aria-label="위로">▲</button><button type="button" class="plain sm" data-act="bdown" aria-label="아래로">▼</button><button type="button" class="plain sm" data-act="brm">삭제</button></span></div>
    ${f}</div>`;
}

function formFields(c) {
  const cnt = (f, max) => `<span class="cnt" data-for="${f}">0/${max}</span>`;
  const theme = c.theme in THEMES ? c.theme : "plain";
  return `
    <label class="fld"><span class="fl">이름 *</span><input class="line wide" data-f="name" value="${esc(c.name)}" placeholder="탭에 표시될 이름"></label>
    <label class="fld"><span class="fl">포부 (한 줄, 이름 아래에 보여요)</span><input class="line wide" data-f="slogan" value="${esc(c.slogan)}"></label>
    <label class="fld"><span class="fl">머리 모양</span><select class="line wide" data-f="theme">${Object.entries(THEMES)
      .map(([k, v]) => `<option value="${k}" ${k === theme ? "selected" : ""}>${v}</option>`).join("")}</select></label>
    <div class="fld"><span class="fl">내용 블록</span>
      <div class="blks">${parseBlocks(c.blocks).map(blockEd).join("")}</div>
      <div class="addrow"><span class="mute" style="font-size:12px;width:100%">+ 블록 추가</span>${Object.entries(BT)
        .map(([k, v]) => `<button type="button" class="plain sm" data-add="${k}">${esc(v.replace(/ \(.*\)/, ""))}</button>`).join("")}</div>
      <p class="mute" style="margin:0;font-size:12px">글 안에서 **이렇게** 감싸면 굵게 보여요. ▲▼로 순서를 바꿔요. 사진은 ${LIM.maxImgs}장까지, 올리면 자동으로 작게 줄여요.</p>
    </div>`;
}

// 편집 칸에서 블록 목록 만들기. 빈 블록은 빼요.
function collectBlocks(card) {
  const out = [];
  for (const el of card.querySelectorAll(".blk")) {
    const t = el.dataset.t;
    const v = (k) => (el.querySelector(`[data-k="${k}"]`)?.value || "").trim();
    if (t === "hr") { out.push({ t }); continue; }
    if (t === "list") {
      const items = v("items").split("\n").map((x) => x.trim()).filter(Boolean);
      if (items.length || v("title")) out.push({ t, title: v("title"), items });
      continue;
    }
    if (t === "img") {
      if (el.dataset.loading) return { error: "사진을 올리는 중이에요. 잠시만 기다려 주세요." };
      if (v("id")) out.push({ t, id: v("id"), cap: v("cap") });
      continue;
    }
    if (v("text")) out.push({ t, text: v("text") });
  }
  if (out.filter((x) => x.t === "img").length > LIM.maxImgs) return { error: `사진은 ${LIM.maxImgs}장까지 넣을 수 있어요.` };
  return { blocks: JSON.stringify(out) };
}

function bindCounters(card) {
  const upd = (el) => {
    const c = card.querySelector(`.cnt[data-for="${el.dataset.f}"]`);
    if (c) c.textContent = `${el.value.length}/${el.getAttribute("maxlength")}`;
  };
  card.querySelectorAll("[data-f][maxlength]").forEach((el) => { upd(el); el.addEventListener("input", () => upd(el)); });
  const bc = card.querySelector("[data-blkcnt]");
  if (!bc) return;
  const updB = () => {
    const r = collectBlocks(card);
    const n = r.blocks ? r.blocks.length : null;
    bc.textContent = n == null ? "확인 필요" : `${n}/${LIM.blocks}`;
    bc.classList.toggle("over", n == null || n > LIM.blocks);
  };
  updB();
  card.addEventListener("input", updB);
  card.addEventListener("click", () => setTimeout(updB));
}

function collectForm(card) {
  const v = (f) => card.querySelector(`[data-f="${f}"]`).value;
  const name = v("name").trim();
  if (!name) return { error: "이름을 입력해 주세요." };
  const r = collectBlocks(card);
  if (r.error) return r;
  const theme = v("theme") in THEMES ? v("theme") : "plain";
  return { data: { name, slogan: v("slogan").trim(), theme, blocks: r.blocks } };
}

// 블록 추가/이동/삭제 버튼. 처리했으면 true
function handleBlockButtons(card, e, say) {
  const btn = e.target.closest("button");
  if (!btn || !card.contains(btn)) return false;
  const list = card.querySelector(".blks");
  if (btn.dataset.add) {
    if (btn.dataset.add === "img" && list.querySelectorAll('.blk[data-t="img"]').length >= LIM.maxImgs) { say(`사진은 ${LIM.maxImgs}장까지 넣을 수 있어요.`); return true; }
    list.insertAdjacentHTML("beforeend", blockEd({ t: btn.dataset.add, text: "", title: "", items: [], id: "", cap: "" }));
    const last = list.lastElementChild;
    last.scrollIntoView({ behavior: "smooth", block: "center" });
    last.querySelector("input,textarea")?.focus({ preventScroll: true });
    return true;
  }
  const act = btn.dataset.act;
  const blk = btn.closest(".blk");
  if (!blk) return false;
  if (act === "bup" && blk.previousElementSibling) { list.insertBefore(blk, blk.previousElementSibling); return true; }
  if (act === "bdown" && blk.nextElementSibling) { list.insertBefore(blk.nextElementSibling, blk); return true; }
  if (act === "brm") { blk.remove(); return true; }
  return act === "bup" || act === "bdown";
}

/* ---------- 입후보자 링크 (#join): 회원가입 / 로그인 / 내 페이지 꾸미기 ---------- */
const loginIdOf = (u) => (u?.email ? u.email.split("@")[0] : "");

async function viewJoin(atRoot) {
  let modes;
  try { modes = await api.getModes(); }
  catch (e) { main.innerHTML = `<section class="card"><div class="msg">서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.</div></section>`; return; }
  if (api.roleOf(user) === "candidate") return viewMe(modes);

  main.innerHTML = `<section class="card title"><h1>입후보자 페이지</h1>
    <p class="mute" style="margin:0">${modes.registration
      ? "처음이면 회원가입으로 내 후보 페이지를 만들고, 다음부터는 로그인해서 고쳐요."
      : "지금은 입후보 접수 기간이 아니에요. 이미 가입했다면 로그인해서 내 페이지를 볼 수 있어요."}</p></section>
    ${modes.registration ? `
    <form id="sform" class="stack" style="gap:12px" novalidate>
      <section class="card stack">
        <h2 class="plainh" style="font-size:16px">회원가입</h2>
        <label class="fld"><span class="fl">후보 이름 (탭에 표시돼요)</span><input class="line wide" id="sname" autocomplete="off"></label>
        <label class="fld"><span class="fl">아이디 (영어 소문자, 숫자, _ - / 3~20자)</span><input class="line wide" id="sid" maxlength="20" autocomplete="username" autocapitalize="off"></label>
        <label class="fld"><span class="fl">비밀번호 (6자 이상)</span><input class="line wide" id="spw" type="password" autocomplete="new-password"></label>
        <label class="fld"><span class="fl">비밀번호 확인</span><input class="line wide" id="spw2" type="password" autocomplete="new-password"></label>
        <p class="mute" style="margin:0">잊어버린 비밀번호는 찾을 수 없어요. 잊으면 이사진에게 말해서 계정을 지우고 새로 가입해야 해요.</p>
        <div id="smsg" role="status"></div>
        <div><button type="submit" class="primary" id="sbtn">가입하고 페이지 만들기</button></div>
      </section>
    </form>` : ""}
    <form id="clform" class="stack" style="gap:12px">
      <section class="card stack">
        <h2 class="plainh" style="font-size:16px">${modes.registration ? "이미 가입했어요 (로그인)" : "로그인"}</h2>
        <label class="fld"><span class="fl">아이디</span><input class="line wide" id="clid" autocomplete="username" autocapitalize="off"></label>
        <label class="fld"><span class="fl">비밀번호</span><input class="line wide" id="clpw" type="password" autocomplete="current-password"></label>
        ${api.isPreview ? `<p class="mute" style="margin:0">미리보기용 계정: 아이디 demo-a, 비밀번호 demo123 (후보 B는 demo-b)</p>` : ""}
        <div id="clmsg" role="status"></div>
        <div><button type="submit" class="primary">로그인</button></div>
      </section>
    </form>
    <div class="foot">${atRoot ? "" : `<a href="#">← 처음 화면으로</a> · `}<a href="#admin">관리자 들어가기</a></div>`;

  document.getElementById("clform").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await api.loginCandidate(document.getElementById("clid").value, document.getElementById("clpw").value); route(); }
    catch (err) { document.getElementById("clmsg").innerHTML = `<div class="msg">로그인하지 못했어요. 아이디와 비밀번호를 확인해 주세요.</div>`; }
  });

  const sform = document.getElementById("sform");
  if (sform) sform.addEventListener("submit", async (e) => {
    e.preventDefault();
    const smsg = document.getElementById("smsg");
    const say = (t) => (smsg.innerHTML = `<div class="msg">${esc(t)}</div>`);
    const name = document.getElementById("sname").value.trim();
    const id = document.getElementById("sid").value.trim().toLowerCase();
    const pw = document.getElementById("spw").value;
    if (!name) return say("후보 이름을 입력해 주세요.");
    if (!/^[a-z0-9_-]{3,20}$/.test(id)) return say("아이디는 영어 소문자, 숫자, _ - 로 3~20자여야 해요.");
    if (pw.length < 6) return say("비밀번호는 6자 이상이어야 해요.");
    if (pw !== document.getElementById("spw2").value) return say("비밀번호 확인이 달라요.");
    const btn = document.getElementById("sbtn");
    btn.disabled = true;
    busy = true;
    try {
      await api.signupCandidate({ loginId: id, password: pw, name });
      busy = false;
      route();
    } catch (err) {
      busy = false;
      btn.disabled = false;
      say({ "id-taken": "이미 쓰고 있는 아이디예요. 다른 아이디로 해 주세요.", weak: "비밀번호가 너무 약해요. 6자 이상으로 해 주세요.",
        closed: "입후보 접수가 끝났어요. 이사진에게 말해 주세요." }[err.code] || "가입하지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
  });
}

async function viewMe(modes) {
  main.innerHTML = `<section class="card"><p class="mute" style="margin:0">불러오는 중...</p></section>`;
  let r;
  try { r = await api.getMyCandidate(); }
  catch (e) { main.innerHTML = `<section class="card"><div class="msg">불러오지 못했어요. 잠시 후 다시 시도해 주세요.</div></section>`; return; }

  const leave = async () => { try { await api.logout(); } catch (e) { /* 무시 */ } location.hash = ""; route(); };
  const head = (sub) => `<section class="card title">
      <div class="between"><h1 style="margin:0">내 후보 페이지</h1><button class="plain" id="mexit">나가기</button></div>
      <p class="mute" style="margin:12px 0 0">아이디: <b>${esc(loginIdOf(user))}</b></p>${sub || ""}</section>`;
  const bindExit = () => (document.getElementById("mexit").onclick = leave);

  if (r.banned) {
    main.innerHTML = head(`<div class="msg" style="margin-top:12px">이 계정은 사용할 수 없게 됐어요. 이사진에게 문의해 주세요.</div>`);
    return bindExit();
  }
  if (!r.cand) {
    if (!modes.registration) {
      main.innerHTML = head(`<div class="msg" style="margin-top:12px">내 후보 페이지가 없고, 지금은 입후보 접수 기간이 아니에요. 이사진에게 문의해 주세요.</div>`);
      return bindExit();
    }
    main.innerHTML = head(`<p style="margin:12px 0 0">후보 페이지가 지워졌어요. 새로 만들 수 있어요.</p>`) + `
      <form id="nform" class="stack" style="gap:12px"><section class="card stack">
        <label class="fld"><span class="fl">후보 이름</span><input class="line wide" id="nname" autocomplete="off"></label>
        <div id="nmsg" role="status"></div><div><button type="submit" class="primary">페이지 만들기</button></div></section></form>`;
    bindExit();
    document.getElementById("nform").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("nname").value.trim();
      if (!name) return (document.getElementById("nmsg").innerHTML = `<div class="msg">후보 이름을 입력해 주세요.</div>`);
      try { await api.createMyPage(name); viewMe(modes); }
      catch (err) { document.getElementById("nmsg").innerHTML = `<div class="msg">만들지 못했어요.</div>`; }
    });
    return;
  }

  const c = r.cand;
  const noteBox = r.note ? `<section class="card note"><b>이사진의 수정 제안</b><p class="bp" style="margin:6px 0 0">${esc(r.note)}</p></section>` : "";
  if (!modes.registration) {
    main.innerHTML = head(`<div class="msg" style="margin-top:12px">입후보 접수가 끝나서 더 고칠 수 없어요. 고칠 게 있으면 이사진에게 말해 주세요.</div>`) + noteBox + candidateArticle(c, false);
    return bindExit();
  }

  main.innerHTML = head(`<p class="mute" style="margin:8px 0 0">여기서는 내 페이지만 보여요. 다른 후보의 페이지는 투표 모드가 켜지기 전까지 볼 수 없어요. 아래 블록을 골라 쌓아서 꾸며요. 고칠 때마다 맨 아래 미리보기가 바로 바뀌고, <b>저장</b>을 눌러야 반영돼요.</p>`) + noteBox + `
    <section class="card stack ed" id="medit">
      ${formFields(c)}
      <div class="msgbox" role="status"></div>
      <div class="actions"><div class="grp"><button type="button" class="primary" data-act="save">저장</button><button type="button" class="plain" data-act="topv">미리보기로 이동 ↓</button></div></div>
    </section>
    <p class="mute" style="margin:4px 2px 0">조합원에게 이렇게 보여요 (저장 전 미리보기)</p>
    <div id="mpv"></div>`;
  bindExit();

  const card = document.getElementById("medit");
  bindCounters(card);
  const msg = card.querySelector(".msgbox");
  const say = (t, dark) => (msg.innerHTML = t ? `<div class="msg${dark ? " dark" : ""}">${esc(t)}</div>` : "");
  const pv = document.getElementById("mpv");
  let tmr = 0;
  const refresh = () => {
    clearTimeout(tmr);
    tmr = setTimeout(() => {
      const r = collectForm(card);
      if (r.data) pv.innerHTML = candidateArticle(r.data, false);
    }, 250);
  };
  refresh();
  card.addEventListener("input", refresh);
  card.addEventListener("change", refresh);
  card.addEventListener("change", async (e) => {
    const fi = e.target.closest("input[data-file]");
    if (!fi || !fi.files[0]) return;
    const blk = fi.closest(".blk");
    const st = blk.querySelector(".imgst");
    const file = fi.files[0];
    fi.value = "";
    if (!/^image\//.test(file.type)) { st.textContent = "사진 파일만 올릴 수 있어요."; return; }
    blk.dataset.loading = "1";
    st.textContent = "줄이는 중...";
    try {
      const data = await fileToDataUrl(file);
      st.textContent = "올리는 중...";
      const id = await api.uploadImage(data);
      imgCache.set(id, data);
      blk.querySelector('[data-k="id"]').value = id;
      blk.querySelector(".imgpick").innerHTML = `<img data-img="${esc(id)}" alt="">`;
      st.textContent = "올렸어요. 저장을 눌러야 페이지에 반영돼요.";
    } catch (err) {
      st.textContent = err?.message === "too-big" ? "사진이 너무 커요. 다른 사진으로 해 주세요." : `올리지 못했어요 (${err?.code || err?.message || "알 수 없음"}). Firebase 규칙에 images가 들어갔는지 확인해 주세요.`;
    }
    delete blk.dataset.loading;
    refresh();
  });
  card.addEventListener("click", async (e) => {
    if (handleBlockButtons(card, e, say)) return refresh();
    const act = e.target.dataset?.act;
    if (act === "topv") return pv.scrollIntoView({ behavior: "smooth", block: "start" });
    if (act !== "save") return;
    const res = collectForm(card);
    if (res.error) return say(res.error);
    e.target.disabled = true;
    try {
      await api.updateMyCandidate(c.id, { ...res.data, order: typeof c.order === "number" ? c.order : Date.now() });
      say("저장했어요.", true);
      // 페이지에서 빠진 사진은 지워서 정리
      const keep = parseBlocks(res.data.blocks).filter((b) => b.t === "img").map((b) => b.id);
      api.cleanupMyImages(keep).catch(() => {});
    }
    catch (err) { say(`저장하지 못했어요 (${err?.code || err?.message || "알 수 없음"}). 입후보 모드가 꺼졌거나, 로그인이 풀렸거나, Firebase 규칙이 최신이 아닐 수 있어요.`); }
    e.target.disabled = false;
  });
}

/* ---------- 관리자: 코드 입력 → (실제 사이트는) 비밀번호 → 관리 화면 ---------- */
function viewAdmin() {
  if (!adminOn) {
    main.innerHTML = `<section class="card title"><h1>관리자 들어가기</h1><p class="mute" style="margin:0">이사진만 들어올 수 있어요. 코드를 입력해 주세요.</p></section>
    <form id="dform" class="stack" style="gap:12px">
      <section class="card">
        <label class="ql" for="dcode">코드</label>
        <input class="line" id="dcode" autocomplete="off" autocapitalize="off">
        <div id="dmsg" role="status" style="margin-top:12px"></div>
      </section>
      <div class="actions"><button type="submit" class="primary">들어가기</button><a href="#">← 돌아가기</a></div>
    </form>`;
    document.getElementById("dform").addEventListener("submit", (e) => {
      e.preventDefault();
      if (document.getElementById("dcode").value.trim().toLowerCase() === "admin") { adminOn = true; viewAdmin(); }
      else document.getElementById("dmsg").innerHTML = `<div class="msg">코드가 맞지 않아요.</div>`;
    });
    document.getElementById("dcode").focus();
    return;
  }
  if (api.roleOf(user) !== "admin") {
    if (api.isPreview) { api.loginAdmin(""); return; }
    main.innerHTML = `<section class="card title"><h1>관리자 모드</h1><p class="mute" style="margin:0">비밀번호를 입력해 주세요.</p></section>
    <form id="lform" class="stack" style="gap:12px">
      <section class="card">
        <label class="ql" for="apw">비밀번호</label>
        <input class="line" id="apw" type="password" autocomplete="current-password">
        <div id="amsg" role="status" style="margin-top:12px"></div>
      </section>
      <div class="actions"><button type="submit" class="primary">로그인</button><a href="#" id="aexit">← 나가기</a></div>
    </form>`;
    document.getElementById("aexit").onclick = () => { adminOn = false; };
    document.getElementById("lform").addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await api.loginAdmin(document.getElementById("apw").value); }
      catch (err) { document.getElementById("amsg").innerHTML = `<div class="msg">로그인하지 못했어요. 비밀번호를 확인해 주세요.</div>`; }
    });
    return;
  }
  renderAdmin();
}

async function exitAdmin() {
  adminOn = false; adminTab = "status";
  try { await api.logout(); } catch (e) { /* 무시 */ }
  location.hash = "";
  route();
}

function adminShell(body) {
  const items = [["status", "현황"], ["cands", "후보·계정 관리"], ["members", "조합원 명단"]];
  main.innerHTML = `
    <section class="card title">
      <div class="between"><h1 style="margin:0">관리자 모드</h1><button class="plain" id="alogout">나가기</button></div>
    </section>
    <nav class="tabs" aria-label="관리 메뉴">${items.map(([k, t]) =>
      `<a href="#admin" data-tab="${k}" ${k === adminTab ? 'class="on" aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
    ${body}`;
  document.getElementById("alogout").onclick = exitAdmin;
  main.querySelectorAll("[data-tab]").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault(); adminTab = a.dataset.tab; renderAdmin();
  }));
}

async function renderAdmin() {
  main.innerHTML = `<section class="card"><p class="mute" style="margin:0">불러오는 중...</p></section>`;
  let d, all, accounts, notes = {};
  try {
    [d, all, accounts] = await Promise.all([api.loadAdmin(), api.getAllCandidates(), api.getAccounts()]);
    if (adminTab === "cands") notes = await api.getNotes();
  }
  catch (e) {
    main.innerHTML = `<section class="card stack"><div class="msg">데이터를 읽지 못했어요. 관리자 계정이 아니거나 규칙 설정이 안 됐을 수 있어요.</div>
      <div><button class="plain" id="alogout">나가기</button></div></section>`;
    document.getElementById("alogout").onclick = exitAdmin;
    return;
  }
  if (adminTab === "cands") adminCands(d, all, accounts, notes);
  else if (adminTab === "members") adminMembers(d);
  else adminStatus(d, all, accounts);
}

/* --- 관리자: 현황 (입후보 모드 / 투표 모드) --- */
function modeCard(key, label, on, desc) {
  return `<section class="card">
    <div class="ql" style="margin-bottom:10px">${label}: <b>${on ? "켜짐" : "꺼짐"}</b></div>
    <div class="seg" role="group" aria-label="${label} 켜기 또는 끄기" data-mode="${key}">
      <button type="button" data-v="1" aria-pressed="${on}" class="${on ? "on" : ""}">켜기</button>
      <button type="button" data-v="0" aria-pressed="${!on}" class="${!on ? "on" : ""}">끄기</button>
    </div>
    <p class="mute" style="margin:10px 0 0">${desc}</p>
  </section>`;
}

function adminStatus(d, cands, accounts) {
  const { open, registration, voters, ballots, members } = d;
  const counts = {};
  cands.forEach((c) => (counts[c.id] = 0));
  let unknown = 0;
  ballots.forEach((id) => (id in counts ? counts[id]++ : unknown++));
  const total = ballots.length;
  const mismatch = total !== voters.length;
  const notVoted = members.filter((n) => !voters.includes(n));
  const joinUrl = location.href.split("#")[0];

  adminShell(`
    ${modeCard("registration", "입후보 모드", registration,
      "켜면 사이트에 들어온 사람에게 회원가입/로그인 창이 떠요. 가입할 때마다 후보 탭이 하나씩 생기고, 입후보자는 자기 탭만 보고 고칠 수 있어요. 켜면 투표 모드는 자동으로 꺼져요.")}
    <section class="card stack">
      <label class="ql" for="joinurl" style="margin:0">입후보자에게만 보낼 링크</label>
      <input class="line wide" id="joinurl" readonly value="${esc(joinUrl)}">
      <div><button class="plain" id="copyjoin">링크 복사</button> <span class="mute" id="copymsg"></span></div>
      <p class="mute" style="margin:0">이 링크를 아는 사람은 입후보 모드가 켜져 있는 동안 누구나 가입할 수 있어요. 입후보자에게만 보내 주세요. 접수가 끝나면 투표 모드를 켜거나 입후보 모드를 꺼 주세요.</p>
    </section>
    ${modeCard("open", "투표 모드", open,
      "켜면 일반 화면처럼 후보 탭이 모두에게 보이고 조합원이 투표할 수 있어요. 켜면 입후보 모드는 자동으로 꺼져요. 끄면 조합원은 후보 소개도 투표도 볼 수 없어요.")}
    <section class="card">
      <p style="margin:0">투표한 사람 <b>${voters.length}</b>명 / 명단 <b>${members.length}</b>명 / 집계된 표 <b>${total}</b>표 / 후보 <b>${cands.length}</b>명 (가입 계정 ${accounts.length}개)</p>
      ${mismatch ? `<div class="warn">투표자 수(${voters.length})와 표 수(${total})가 달라요. 결과를 발표하기 전에 원인을 확인해 주세요.</div>` : ""}
      ${unknown ? `<div class="warn">현재 후보 목록에 없는 표가 ${unknown}표 있어요. 삭제된 후보에게 간 표일 수 있어요.</div>` : ""}
      ${cands.length ? cands.map((c) => {
        const n = counts[c.id], p = total ? Math.round((n / total) * 100) : 0;
        return `<div class="bar-row"><div class="top"><span>${esc(c.name)}</span><span>${n}표 (${p}%)</span></div><div class="bar-bg"><div class="bar" style="width:${p}%"></div></div></div>`;
      }).join("") : `<p class="mute" style="margin:12px 0 0">등록된 후보가 없어요. 입후보 모드를 켜고 링크를 보내 주세요.</p>`}
    </section>
    <section class="card">
      <h2 class="plainh" style="font-size:16px;margin-bottom:6px">아직 투표 안 한 조합원 (${notVoted.length}명)</h2>
      <p class="mute" style="margin:0">${notVoted.length ? esc(notVoted.join(", ")) : "없음"}</p>
    </section>
    <section class="card stack">
      <h2 class="plainh" style="font-size:16px">투표 초기화</h2>
      <p class="mute" style="margin:0">투표한 사람 기록과 표가 모두 지워져요. 지우면 이미 투표한 이름도 다시 투표할 수 있어요. 되돌릴 수 없어요.</p>
      <div id="rmsg" role="status"></div>
      <div><button class="plain" id="areset">투표 기록 전부 지우기</button></div>
    </section>`);

  main.querySelectorAll("[data-mode]").forEach((seg) => seg.querySelectorAll("button").forEach((b) => b.addEventListener("click", async () => {
    const key = seg.dataset.mode;
    const want = b.dataset.v === "1";
    if (want === (key === "open" ? open : registration)) return;
    const name = key === "open" ? "투표 모드" : "입후보 모드";
    const otherOn = key === "open" ? registration : open;
    const otherName = key === "open" ? "입후보 모드" : "투표 모드";
    const extra = want && otherOn ? `<br><span class="mute">${otherName}는 자동으로 꺼져요.</span>` : "";
    const ok = await confirmDialog(`${name}를 ${want ? "켤까요?" : "끌까요?"}${extra}`, want ? "켜기" : "끄기");
    if (!ok) return;
    try {
      if (want) await api.setMode(key === "open" ? "registration" : "open", false);
      await api.setMode(key, want);
    } catch (e) { /* 아래에서 다시 그림 */ }
    renderAdmin();
  })));
  document.getElementById("copyjoin").onclick = async () => {
    const inp = document.getElementById("joinurl");
    inp.select();
    try { await navigator.clipboard.writeText(inp.value); document.getElementById("copymsg").textContent = "복사했어요."; }
    catch (e) { document.getElementById("copymsg").textContent = "선택됐어요. 길게 눌러 복사해 주세요."; }
  };
  document.getElementById("areset").onclick = async () => {
    const ok = await confirmDialog(`투표 기록을 <b>모두</b> 지울까요?<br><span class="mute">투표한 사람 ${voters.length}명, 표 ${total}표가 사라지고 되돌릴 수 없어요. 모든 이름이 다시 투표할 수 있게 돼요.</span>${open ? `<br><span class="mute">투표 모드가 켜져 있어서 지우는 동안 들어온 표가 섞일 수 있어요. 조용할 때 눌러 주세요.</span>` : ""}`, "모두 지우기");
    if (!ok) return;
    try { await api.resetVotes(); renderAdmin(); }
    catch (e) { document.getElementById("rmsg").innerHTML = `<div class="msg">지우지 못했어요 (${esc(e?.code || e?.message || "알 수 없음")}). 규칙이 최신인지 확인해 주세요.</div>`; }
  };
}

/* --- 관리자: 후보와 계정 관리 (내용은 못 고치고, 수정 제안만 보내요) --- */
function adminCandBlock(c, i, n, votes, acc, note) {
  return `<div class="stack acand" data-id="${esc(c.id)}" style="gap:8px">
    <div class="between adm-bar"><span><b>${i + 1}. ${esc(c.name || "이름 없음")}</b> <span class="mute">${acc ? `아이디 ${esc(acc.loginId)}${acc.banned ? " · 차단됨" : ""}` : "가입 계정 없음"} · 현재 ${votes}표</span></span></div>
    ${candidateArticle(c, false)}
    <section class="card stack">
      <label class="fld"><span class="fl">수정 제안 (후보자가 편집할 때 맨 위에 보여요) <span class="cnt" data-for="note">0/${LIM.note}</span></span>
        <textarea class="line" data-f="note" maxlength="${LIM.note}" placeholder="예: 공약 2번에 구체적인 시기를 넣어 주세요.">${esc(note?.text || "")}</textarea></label>
      ${note?.text ? `<p class="mute" style="margin:0">지금 보낸 제안이 있어요. 고쳐서 다시 보내면 바뀌어요.</p>` : ""}
      <div class="msgbox" role="status"></div>
      <div class="actions">
        <div class="grp"><button type="button" class="primary" data-act="note">제안 보내기</button>
          ${note?.text ? `<button type="button" class="plain" data-act="unnote">제안 지우기</button>` : ""}</div>
        <div class="grp"><button type="button" class="plain sm" data-act="up" ${i === 0 ? "disabled" : ""} aria-label="탭 앞으로">▲</button>
          <button type="button" class="plain sm" data-act="down" ${i === n - 1 ? "disabled" : ""} aria-label="탭 뒤로">▼</button>
          <button type="button" class="link" data-act="del">탭 삭제</button>
          ${acc ? `<button type="button" class="link" data-act="delacc">계정까지 삭제</button>` : ""}</div>
      </div>
    </section>
  </div>`;
}

function adminCands(d, cands, accounts, notes) {
  const votes = {};
  d.ballots.forEach((id) => (votes[id] = (votes[id] || 0) + 1));
  const accOf = {};
  accounts.forEach((a) => (accOf[a.uid] = a));

  adminShell(`
    <section class="card">
      <h2 class="plainh" style="font-size:16px">후보 탭 (${cands.length})</h2>
      <p class="mute" style="margin:8px 0 0">조합원이 투표할 때 보는 모습 그대로예요. 내용은 후보자 본인만 고칠 수 있고, 관리자는 <b>수정 제안</b>을 보내요. 탭 순서는 ▲▼로 바꿔요.</p>
      <div id="cmsg" role="status"></div>
    </section>
    ${cands.map((c, i) => adminCandBlock(c, i, cands.length, votes[c.id] || 0, accOf[c.id], notes[c.id])).join("") ||
      `<section class="card"><p class="mute" style="margin:0">아직 후보가 없어요. 입후보 모드를 켜고 링크를 보내 주세요.</p></section>`}
    <section class="card stack">
      <h2 class="plainh" style="font-size:16px">가입 계정 (${accounts.length})</h2>
      <p class="mute" style="margin:0">차단하면 그 계정은 더 이상 페이지를 만들거나 고칠 수 없어요. 탭이 없는 계정도 여기서 정리할 수 있어요.</p>
      ${accounts.length ? accounts.map((a) => {
        const has = cands.some((c) => c.id === a.uid);
        return `<div class="between acc" data-uid="${esc(a.uid)}"><span><b>${esc(a.loginId)}</b> <span class="mute">${a.banned ? "차단됨" : has ? "탭 있음" : "탭 없음"}</span></span>
          <button type="button" class="plain" data-ban="${a.banned ? "0" : "1"}">${a.banned ? "차단 해제" : "차단"}</button></div>`;
      }).join("") : `<p class="mute" style="margin:0">가입한 계정이 없어요.</p>`}
    </section>`);

  const topMsg = (t) => (document.getElementById("cmsg").innerHTML = `<div class="msg" style="margin-top:10px">${esc(t)}</div>`);

  main.querySelectorAll(".acc").forEach((row) => row.querySelector("[data-ban]").addEventListener("click", async (e) => {
    const ban = e.target.dataset.ban === "1";
    if (ban && !(await confirmDialog("이 계정을 차단할까요?<br><span class=\"mute\">탭은 그대로 두고, 이 계정은 더 이상 고칠 수 없어요.</span>", "차단"))) return;
    try { await api.banAccount(row.dataset.uid, ban); renderAdmin(); }
    catch (err) { topMsg("바꾸지 못했어요."); }
  }));

  main.querySelectorAll(".acand").forEach((box) => {
    const id = box.dataset.id;
    const idx = cands.findIndex((c) => c.id === id);
    const msg = box.querySelector(".msgbox");
    const say = (t, dark) => (msg.innerHTML = t ? `<div class="msg${dark ? " dark" : ""}">${esc(t)}</div>` : "");
    bindCounters(box);

    box.addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-act]");
      if (!btn) return;
      const act = btn.dataset.act;

      if (act === "note") {
        const text = box.querySelector('[data-f="note"]').value.trim();
        if (!text) return say("제안 내용을 적어 주세요.");
        btn.disabled = true;
        try { await api.setNote(id, text); say("보냈어요. 후보자가 편집 화면에 들어가면 보여요.", true); }
        catch (err) { say("보내지 못했어요. 규칙에 notes가 들어갔는지 확인해 주세요."); }
        btn.disabled = false;
      } else if (act === "unnote") {
        try { await api.deleteNote(id); renderAdmin(); } catch (err) { say("지우지 못했어요."); }
      } else if (act === "up" || act === "down") {
        const j = act === "up" ? idx - 1 : idx + 1;
        if (j < 0 || j >= cands.length) return;
        const a = cands[idx], b = cands[j];
        const oa = a.order ?? idx * 10;
        let ob = b.order ?? j * 10;
        if (oa === ob) ob += act === "up" ? -1 : 1;
        try {
          await Promise.all([api.patchCandidate(a.id, { order: ob }), api.patchCandidate(b.id, { order: oa })]);
          renderAdmin();
        } catch (err) { say("순서를 바꾸지 못했어요."); }
      } else if (act === "del" || act === "delacc") {
        const n = votes[id] || 0;
        const withAcc = act === "delacc";
        const warn = (d.open ? `<br><span class="mute">투표 모드가 켜져 있어요. 삭제하면 투표 화면에서도 바로 사라져요.</span>` : "") +
          (n ? `<br><span class="mute">이 후보에게 이미 ${n}표가 있어요. 표는 남고, 현황에 "후보 목록에 없는 표"로 표시돼요.</span>` : "");
        const ok = await confirmDialog(withAcc
          ? `<b>${esc(cands[idx].name)}</b> 후보의 탭과 계정을 삭제할까요?<br><span class="mute">탭이 지워지고 이 계정은 차단돼요. 같은 아이디로는 다시 가입할 수 없어요.</span>${warn}`
          : `<b>${esc(cands[idx].name)}</b> 탭을 삭제할까요?${warn}`, "삭제");
        if (!ok) return;
        try {
          await api.deleteCandidate(id);
          if (withAcc) await api.banAccount(id, true);
          try { await api.deleteImagesOf(id); } catch (e2) { /* 사진이 없으면 무시 */ }
          try { await api.deleteNote(id); } catch (e2) { /* 제안이 없으면 무시 */ }
          renderAdmin();
        } catch (err) { say("삭제하지 못했어요."); }
      }
    });
  });
}

/* --- 관리자: 조합원 명단 --- */
function adminMembers(d) {
  adminShell(`
    <section class="card">
      <h2 class="plainh" style="font-size:16px;margin-bottom:6px">등록된 조합원 (${d.members.length}명)</h2>
      <p class="mute" style="margin:0">${d.members.length ? esc(d.members.join(", ")) : "아직 없어요."}</p>
    </section>
    <section class="card stack">
      <h2 class="plainh" style="font-size:16px">명단 추가</h2>
      <p class="mute" style="margin:0">한 줄에 한 명씩 붙여넣으세요. 공백은 자동으로 무시돼요. 같은 이름이 두 명 이상이면 "김민수A"처럼 구분해서 적고 본인에게 알려주세요.</p>
      <textarea class="line" id="amembers" aria-label="조합원 명단" placeholder="홍길동&#10;김민수"></textarea>
      <div id="mmsg" role="status"></div>
      <div><button class="primary" id="aadd">명단에 추가</button></div>
    </section>`);
  document.getElementById("aadd").onclick = async () => {
    const names = [...new Set(document.getElementById("amembers").value.split("\n").map(norm).filter(Boolean))];
    if (!names.length) return;
    try { await api.addMembers(names); renderAdmin(); }
    catch (e) { document.getElementById("mmsg").innerHTML = `<div class="msg">저장하지 못했어요.</div>`; }
  };
}

route();
