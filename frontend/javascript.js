const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const rnd = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const L = [["kairat_k", 1214, 31, 12, 3, "ПО-21", 184, 78], ["aidana_m", 1187, 28, 14, 5, "ПО-22", 168, 54], ["danil_v", 1162, 26, 15, 2, "ИС-21", 179, 70], ["madina_s", 1139, 24, 16, 4, "ПО-21", 172, 58], ["timur_z", 1121, 22, 17, 3, "ИС-22", 186, 85], ["alina_r", 1098, 21, 19, 2, "ПО-23", 165, 52], ["ruslan_b", 1076, 19, 18, 6, "ИС-21", 177, 74], ["zarina_t", 1054, 17, 19, 4, "ПО-22", 170, 60], ["artem_l", 1031, 15, 18, 3, "ИС-23", 181, 80], ["dias_n", 1012, 14, 20, 2, "ПО-23", 175, 68]].map(a => ({ n: a[0], e: a[1], w: a[2], l: a[3], d: a[4], g: a[5], h: a[6], kg: a[7] }));
const MORE = [["nurlan_a", 998, 13, 19, 3, "ИС-21"], ["kamila_o", 987, 12, 18, 5, "ПО-22"], ["yerlan_s", 979, 12, 20, 2, "ИС-22"], ["sofia_k", 966, 11, 19, 4, "ПО-23"], ["bekzat_m", 958, 10, 18, 3, "ИС-23"], ["aruzhan_d", 949, 10, 20, 1, "ПО-21"], ["maksim_p", 941, 9, 19, 4, "ИС-21"], ["dana_zh", 932, 9, 21, 2, "ПО-22"], ["arman_t", 924, 8, 19, 5, "ИС-22"], ["aigerim_b", 915, 8, 21, 3, "ПО-23"], ["ilya_g", 906, 7, 20, 2, "ИС-23"], ["togzhan_r", 897, 7, 22, 1, "ПО-21"], ["sanzhar_k", 888, 6, 20, 4, "ИС-21"], ["elina_v", 879, 6, 22, 2, "ПО-22"], ["azamat_u", 870, 5, 21, 3, "ИС-22"], ["diana_s", 861, 5, 23, 1, "ПО-23"], ["olzhas_n", 852, 4, 22, 2, "ИС-23"], ["milana_e", 843, 4, 24, 0, "ПО-21"], ["askar_i", 834, 3, 23, 1, "ИС-21"], ["vika_l", 825, 2, 24, 1, "ПО-22"]].map(a => ({ n: a[0], e: a[1], w: a[2], l: a[3], d: a[4], g: a[5] }));
const ALL = [...L, ...MORE]; ALL.forEach((d, i) => d.rk = i + 1);
const esc = t => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function toast(t) { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 2800) }
const users = [{ n: "demo_user", e: "demo@mogg.battle", p: "demo12345", g: "ПО-21" }]; let me = null;
 
/* routing: #home, #battle, #leaders, #profile, #profile/<ник> */
function route() {
    let [h, arg] = location.hash.slice(1).split("/"); if (!h || !$("#" + h) || !$("#" + h).classList.contains("pg")) h = "home";
    $$(".pg").forEach(p => p.classList.toggle("on", p.id == h));
    $$("nav a").forEach(a => a.hash == "#" + h ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
    if (h == "home") home(); if (h == "leaders") { mount(); list() } if (h == "profile") prof(arg ? decodeURIComponent(arg) : null);
    scrollTo(0, 0)
}
addEventListener("hashchange", route);
const openLogin = () => $("#dl").showModal();
 
/* auth */
function acts() {
    $("#acts").innerHTML = me ? `<a class="who-me" href="#profile">${esc(me.n)}</a><button class="btn" id="out">Выйти</button>` : `<button class="btn" data-o="dl">Войти</button><button class="btn p" data-o="dr">Зарегистрироваться</button>`;
    if (me) $("#out").onclick = () => { me = null; acts(); route() }; $$("[data-o]").forEach(b => b.onclick = () => $("#" + b.dataset.o).showModal())
}
$$("[data-close]").forEach(b => b.onclick = () => b.closest("dialog").close());
$$("[data-sw]").forEach(b => b.onclick = () => { b.closest("dialog").close(); $("#" + b.dataset.sw).showModal() });
$("#fl").onsubmit = e => {
    e.preventDefault(); const u = users.find(x => x.e == $("#le").value.trim() && x.p == $("#lp").value);
    if (!u) { $("#lerr").textContent = "Неверный email или пароль. Проверьте данные и попробуйте снова."; return }
    me = { ...u, elo: 1000 }; $("#dl").close(); acts(); route()
};
$("#fr").onsubmit = e => {
    e.preventDefault(); const n = $("#rn").value.trim(), m = $("#re").value.trim(), p = $("#rp").value, g = $("#rg").value.trim(), E = $("#rerr");
    let r = ""; if (!n || !m || !p || !g) r = "Заполните все поля."; else if (!/^[A-Za-z0-9_]{3,20}$/.test(n)) r = "Никнейм: 3–20 символов, латиница, цифры и «_».";
    else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) r = "Введите email в формате name@site.kz."; else if (p.length < 8) r = "Пароль должен быть не короче 8 символов.";
    else if ([...users, ...ALL].some(x => (x.n || "").toLowerCase() == n.toLowerCase()) || users.some(x => x.e == m)) r = "Никнейм или email уже заняты.";
    E.textContent = r; if (r) return; const u = { n, e: m, p, g }; users.push(u); me = { ...u, elo: 1000 }; $("#dr").close(); acts(); location.hash = "#profile"; route()
};
 
/* battle */
const sizeMock = () => 0; let busy = false, att = 0, stream = null;
function st(c, t) { $("#stc").textContent = c; $("#stt").textContent = t }
$("#cam").onclick = async () => {
    try { const s = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } }); stream = s; $("#v1").srcObject = s; $("#v1").hidden = false; $("#s1").style.display = "none"; st("READY", "Камера включена. Можно запускать скан.") }
    catch (e) { st(e.name == "NotAllowedError" ? "CAMERA_PERMISSION_DENIED" : "CAMERA_ERROR", "Нет доступа к камере. Разрешите её в браузере или запустите демо-скан без камеры.") }
};
$("#go").onclick = () => {
    if (busy) return; busy = true; $("#res").hidden = true; $("#pr").style.width = "0";
    const o = L[Math.floor(Math.random() * L.length)]; $("#oppn").textContent = "Соперник: " + o.n; $("#go").disabled = true;
    st("CONNECTING", "Подключаемся к сопернику…"); setTimeout(() => scan(o), 700)
};
function scan(o) {
    st("SCANNING", "Идёт скан лица: 4 секунды, 10 кадров в секунду."); $$(".cam").forEach(c => c.classList.add("sc")); let n = 0, v = [0, 0];
    const t = setInterval(() => {
        n++; v[0] += Math.random() < .82; v[1] += Math.random() < .82; $("#cnt").textContent = `Кадры ${n}/40, валидных: ${v[0]} и ${v[1]}`; $("#pr").style.width = n * 2.5 + "%";
        if (n >= 40) { clearInterval(t); $$(".cam").forEach(c => c.classList.remove("sc")); end(v, o) }
    }, 100)
}
function end(v, o) {
    busy = false; $("#go").disabled = false;
    if (Math.min(...v) < 24) {
        att++; if (att < 2) { st("INSUFFICIENT_FRAMES", "Валидных кадров меньше 24 из 40. Проверьте свет и положение головы и повторите скан (доступен 1 повтор)."); return }
        att = 0; st("NO_VALID_SCAN", "Скан не засчитан после второй попытки. Elo не изменён."); return
    }
    att = 0; st("EVALUATING", "Сервер пересчитывает Face Score…"); busy = true; setTimeout(() => fin(o), 800)
}
function sc(seed) { const r = rnd(seed), c = [0, 0, 0, 0, 0].map(() => 48 + r() * 47); return { c, s: Math.round(.2 * c[0] + .25 * c[1] + .15 * c[2] + .2 * c[3] + .2 * c[4]) } }
function fin(o) {
    busy = false; const t = Date.now() % 2147483000 + 1, a = sc(t), b = sc(t + 7919), d = a.s - b.s, R = me ? me.elo : 1000, Q = o.e;
    const S = Math.abs(d) <= 2 ? .5 : d > 0 ? 1 : 0, K = 32, EA = 1 / (1 + 10 ** ((Q - R) / 400)), da = Math.round(K * (S - EA));
    const box = (x, w, nm) => {
        const k = S == .5 ? "draw" : w ? "win" : "loss", l = S == .5 ? "Ничья" : w ? "Победа" : "Поражение";
        return `<div><p class="m">${nm}</p><div class="sc2 ${k}">${x.s}</div><div class="lab ${k}">${l}</div><div class="comp"><span>P ${x.c[0] | 0}</span><span>E ${x.c[1] | 0}</span><span>C ${x.c[2] | 0}</span><span>J ${x.c[3] | 0}</span><span>S ${x.c[4] | 0}</span></div></div>`
    };
    $("#rr").innerHTML = box(a, d > 0, me ? me.n : "Вы") + box(b, d < 0, o.n);
    $("#elo").textContent = `Elo по правилам v1.0: ${da >= 0 ? "+" : ""}${da} у вас и ${-da >= 0 ? "+" : ""}${-da} у соперника (K=32, расчётное значение). Mock-режим: рейтинг не меняется. Ничья, если разница Score не больше 2.0.`;
    $("#res").hidden = false; st("COMPLETED", "Батл завершён. Результат ниже.")
}
 
/* leaderboard carousel */
let ci = 0; const n = L.length, car = $("#car");
const sil = (i) => { const c = `hsl(${i * 37 % 360} 8% 62%)`; return `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="36" r="19" fill="${c}"/><path d="M14 100c0-26 15-36 36-36s36 10 36 36z" fill="${c}"/></svg>` };
car.innerHTML = L.map((d, i) => `<article class="lc" data-i="${i}" aria-label="Место ${i + 1}, ${d.n}"><div class="rk">Место ${i + 1}</div><div class="mdl">${sil(i)}</div><h3>${d.n}</h3><p>${d.e} Elo</p><p class="m">${d.w} побед, ${d.l} поражений, ${d.d} ничьих</p><p class="m">Группа ${d.g}</p></article>`).join("");
const cards = $$(".lc"); cards.forEach(c => { c._o = 99; c.onclick = () => { const i = +c.dataset.i; if (i != ci) { ci = i; lay() } } });
function lay() {
    const step = innerWidth < 700 ? 150 : 250; cards.forEach((c, i) => {
        let o = ((i - ci) % n + n) % n; if (o > n / 2) o -= n;
        c.style.transition = Math.abs(o - c._o) > n / 2 ? "none" : ""; c._o = o;
        c.style.transform = `translateX(calc(-50% + ${o * step}px)) scale(${o ? .84 : 1})`; c.style.opacity = Math.abs(o) > 2 ? 0 : o ? .55 : 1; c.style.pointerEvents = Math.abs(o) > 2 ? "none" : "auto";
        c.style.filter = o ? "grayscale(1) brightness(.75)" : "none"; c.style.zIndex = 10 - Math.abs(o); c.classList.toggle("act", !o); c.setAttribute("aria-hidden", Math.abs(o) > 2)
    });
    $("#cl").textContent = `Место ${ci + 1} из ${n}: ${L[ci].n}`; mount()
}
const mv = d => { ci = (ci + d + n) % n; lay() }; $("#pv").onclick = () => mv(-1); $("#nx").onclick = () => mv(1);
car.onkeydown = e => { if (e.key == "ArrowLeft") mv(-1); if (e.key == "ArrowRight") mv(1) };
let sx = null; car.onpointerdown = e => { sx = e.clientX }; car.onpointerup = e => { if (sx !== null && Math.abs(e.clientX - sx) > 40) mv(e.clientX < sx ? 1 : -1); sx = null };
/* 3D */
let R3, scn, cam3, grp, cv;
function mount() {
    if (typeof THREE == "undefined" || !$("#leaders").classList.contains("on")) return;
    try {
        if (!R3) {
            R3 = new THREE.WebGLRenderer({ alpha: true, antialias: true }); cv = R3.domElement; scn = new THREE.Scene(); cam3 = new THREE.PerspectiveCamera(35, 1, .1, 50); cam3.position.set(0, .9, 4.4); cam3.lookAt(0, .8, 0);
            scn.add(new THREE.AmbientLight(0xffffff, .7)); const dl = new THREE.DirectionalLight(0xffffff, .9); dl.position.set(2, 3, 4); scn.add(dl);
            R3.setAnimationLoop(() => { if (!$("#leaders").classList.contains("on") || !grp) return; if (!matchMedia("(prefers-reduced-motion: reduce)").matches) grp.rotation.y += .012; R3.render(scn, cam3) })
        }
        const h = cards[ci].querySelector(".mdl"); h.appendChild(cv); const w = h.clientWidth, ht = h.clientHeight; R3.setSize(w, ht, false); cam3.aspect = w / ht; cam3.updateProjectionMatrix();
        if (grp) scn.remove(grp); grp = build(L[ci], ci); scn.add(grp); cards[ci].querySelector("svg").style.visibility = "hidden"; cards.forEach((c, i) => { if (i != ci) c.querySelector("svg").style.visibility = "visible" })
    } catch (e) { }
}
function build(d, i) {
    const r = rnd(i * 977 + 13), k = (d.h - 150) / 50, wv = (d.kg - 50) / 60, g = new THREE.Group(), M = (c, ro) => new THREE.MeshStandardMaterial({ color: c, roughness: ro || .7 });
    const skin = [0xf1c9a5, 0xd9a47c, 0xb97c57, 0x8d5a3b][i % 4], hair = [0x1a1410, 0x3b2a1c, 0x0d0d0d, 0x5a4630][(i * 3) % 4], fx = .8 + r() * .22;
    const hd = new THREE.Mesh(new THREE.SphereGeometry(.5, 32, 24), M(skin)); hd.scale.set(fx, 1 + k * .12, .9); hd.position.y = 1.2;
    const hr = new THREE.Mesh(new THREE.SphereGeometry(.53, 32, 16, 0, Math.PI * 2, 0, Math.PI * .55), M(hair, .9)); hr.scale.set(fx, 1 + k * .12, .95); hr.position.y = 1.24;
    const bd = new THREE.Mesh(new THREE.CylinderGeometry(.5 + wv * .3, .75 + wv * .4, 1.2, 28), M(0x3a3a40, .8)); bd.position.y = .2;
    const nk = new THREE.Mesh(new THREE.CylinderGeometry(.16, .18, .3, 16), M(skin)); nk.position.y = .72; g.add(hd, hr, bd, nk);
    [-.17, .17].forEach(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(.05, 12, 12), M(0x111111, .4)); e.position.set(x * fx * 1.6, 1.25, .43); g.add(e) }); g.position.y = -.1; return g
}
 
/* invitations (shared by leaderboard and profile) */
let tab = 1, out = [], inc = [{ n: "aidana_m", t: Date.now() + 60000, s: "PENDING" }];
function invite(nick) {
    if (!me) { openLogin(); return }
    if (nick == me.n) return;
    if (out.some(x => x.n == nick && x.s == "PENDING" && Date.now() < x.t)) { toast(`Приглашение для ${nick} уже отправлено`); return }
    out.push({ n: nick, t: Date.now() + 60000, s: "PENDING" }); toast(`Приглашение на батл отправлено: ${nick}. Действует 60 секунд.`)
}
function inv2() {
    if (!$("#inv")) return;
    $("#t1").setAttribute("aria-pressed", tab == 1); $("#t2").setAttribute("aria-pressed", tab == 2); const a = tab == 1 ? inc : out;
    a.forEach(x => { if (x.s == "PENDING" && Date.now() > x.t) x.s = "EXPIRED" });
    $("#inv").innerHTML = a.length ? a.map((x, i) => `<div class="row"><span><a href="#profile/${x.n}">${x.n}</a><br><span class="m">${x.s}${x.s == "PENDING" ? ", осталось " + Math.max(0, Math.ceil((x.t - Date.now()) / 1000)) + " с" : ""}</span></span>${tab == 1 && x.s == "PENDING" ? `<span class="acts"><button class="btn p" data-a="${i}">Принять</button><button class="btn" data-d="${i}">Отклонить</button></span>` : ""}</div>`).join("") : `<p class="m">Здесь пока пусто.</p>`;
    $$("#inv [data-a]").forEach(b => b.onclick = () => { inc[b.dataset.a].s = "ACCEPTED"; location.hash = "#battle" });
    $$("#inv [data-d]").forEach(b => b.onclick = () => { inc[b.dataset.d].s = "DECLINED"; inv2() })
}
setInterval(() => { if ($("#profile").classList.contains("on")) inv2() }, 1000);
 
/* leaderboard: list after top-10 + search over everyone */
const row = d => `<div class="row pr"><span class="rk2">${d.rk}</span><span class="who"><a href="#profile/${d.n}">${d.n}</a><br><span class="m">${d.e} Elo · группа ${d.g} · ${d.w}/${d.l}/${d.d}</span></span><span class="acts"><a class="btn" href="#profile/${d.n}">Профиль</a><button class="btn p" data-inv="${d.n}">На батл</button></span></div>`;
function list() {
    const s = $("#q").value.trim().toLowerCase(), r = s ? ALL.filter(d => d.n.includes(s) || d.g.toLowerCase().includes(s)) : MORE;
    $("#lt").textContent = s ? `Результаты поиска: ${r.length}` : "Остальные участники";
    $("#all").innerHTML = r.length ? r.map(row).join("") : `<p class="m" style="margin-top:.8rem">Никого не нашли. Проверьте никнейм.</p>`;
    $$("#all [data-inv]").forEach(b => b.onclick = () => invite(b.dataset.inv))
}
$("#q").oninput = list;
 
/* profile: own (#profile) or another participant (#profile/<ник>) */
function prof(nick) {
    const el = $("#pf");
    if (nick && (!me || nick != me.n)) {
        const d = ALL.find(x => x.n == nick);
        if (!d) { el.innerHTML = `<h1>Профиль</h1><div class="card"><p>Участник «${esc(nick)}» не найден.</p><p style="margin-top:.8rem"><a class="btn" href="#leaders">К лидерборду</a></p></div>`; return }
        const t = d.w + d.l + d.d, wr = Math.round(d.w / t * 100);
        el.innerHTML = `<p><a class="m" href="#leaders">‹ Назад к лидерборду</a></p>
<div class="phead"><div class="ava">${sil(d.rk - 1)}</div><div><h1>${d.n}</h1><p class="m">Группа ${d.g} · место ${d.rk} из ${ALL.length}${d.rk <= 10 ? " · топ-10" : ""}</p></div>
<div class="acts" style="margin-left:auto"><button class="btn p" id="pinv">Пригласить на батл</button></div></div>
<div class="card"><h2>Статистика</h2><div class="stats"><div><b>${d.e}</b>Elo</div><div><b>${t}</b>батлов</div><div><b>${d.w}</b>побед</div><div><b>${d.l}</b>поражений</div><div><b>${d.d}</b>ничьих</div><div><b>${wr}%</b>винрейт</div></div></div>
<div class="card" style="margin-top:1rem"><h2>3D-модель</h2><p class="m">${d.rk <= 10 ? "Модель участника показывается в карусели лидерборда." : "3D-модель доступна только участникам топ-10."}</p>${d.rk <= 10 ? `<p style="margin-top:.6rem"><button class="btn" id="p3d">Показать в лидерборде</button></p>` : ""}</div>`;
        $("#pinv").onclick = () => invite(d.n);
        if ($("#p3d")) $("#p3d").onclick = () => { ci = d.rk - 1; location.hash = "#leaders"; lay() };
        return
    }
    if (!me) { el.innerHTML = `<h1>Профиль</h1><div class="card"><p>Войдите, чтобы увидеть свой профиль, статистику и приглашения.</p><p class="acts" style="margin-top:.8rem"><button class="btn p" data-o="dl">Войти</button><button class="btn" data-o="dr">Регистрация</button></p></div>`; $$("#pf [data-o]").forEach(b => b.onclick = () => $("#" + b.dataset.o).showModal()); return }
    el.innerHTML = `<div class="phead"><div class="ava">${sil(3)}</div><div><h1>${esc(me.n)}</h1><p class="m">Группа ${esc(me.g)} · ${esc(me.e)}</p></div><div class="acts" style="margin-left:auto"><a class="btn p" href="#battle">В лобби</a></div></div>
<div class="card"><h2>Статистика</h2><p class="m">Elo ${me.elo}, место вне топ-10</p><div class="stats"><div><b>${me.elo}</b>Elo</div><div><b>0</b>батлов</div><div><b>0</b>побед</div><div><b>0</b>поражений</div><div><b>0</b>ничьих</div><div><b>—</b>винрейт</div></div></div>
<div class="grid2" style="margin-top:1rem">
<div class="card"><h2>Приглашения на батл</h2><div class="tabs"><button class="btn" id="t1" aria-pressed="true">Входящие</button><button class="btn" id="t2" aria-pressed="false">Исходящие</button></div><div id="inv"></div><p class="m" style="margin-top:.6rem">Новых соперников ищите в <a href="#leaders">лидерборде</a>.</p></div>
<div class="card"><h2>Управление 3D-моделью</h2><p class="m">Загрузка и публикация доступны при месте в топ-10. Сейчас кнопки неактивны.</p>
<p>Один GLB 2.0 до 25 MiB, до 100 000 треугольников, до 10 mesh nodes, до 8 материалов, до 4 текстур 2048×2048, внешние ссылки запрещены.</p>
<div class="steps"><span>Quarantine</span><span>Validation</span><span>Preview</span><span>Published</span></div>
<label style="display:flex;gap:.5rem;align-items:center"><input type="checkbox" style="width:auto" disabled> Показывать модель в лидерборде</label>
<p class="acts" style="margin-top:.8rem"><button class="btn" disabled>Загрузить GLB</button><button class="btn" disabled>Опубликовать</button><button class="btn" disabled>Удалить</button></p></div></div>`;
    $("#t1").onclick = () => { tab = 1; inv2() }; $("#t2").onclick = () => { tab = 2; inv2() }; inv2()
}
 
/* home: tiles, quick stats, reviews */
const REV0 = [{ n: "kairat_k", r: 5, t: "Скан за 4 секунды и сразу видно результат. Залип на неделю, пока не вышел на первое место.", d: "12.12.2026" }, { n: "madina_s", r: 4, t: "Нравится строгий тёмный дизайн и то, что видно статус на каждом шаге. Хочется больше соперников онлайн.", d: "10.12.2026" }, { n: "timur_z", r: 5, t: "3D-модели в топ-10 выглядят круто, есть ради чего поднимать Elo.", d: "08.12.2026" }, { n: "alina_r", r: 4, t: "Удобно искать участников по группе и сразу кидать приглос на батл.", d: "05.12.2026" }];
const RK = "mogg_reviews";
const revs = () => { try { return JSON.parse(localStorage.getItem(RK)) || [] } catch (e) { return [] } };
const stars = r => `<span class="stars" aria-label="Оценка ${r} из 5">${"★".repeat(r)}<span>${"★".repeat(5 - r)}</span></span>`;
let rate = 5;
function home() {
    const top = ALL[0]; $("#hlead").textContent = `Сейчас первое место у ${top.n} (${top.e} Elo). Всего участников: ${ALL.length}.`;
    $("#hprof").textContent = me ? `Вы вошли как ${me.n}. Elo ${me.elo}, приглашений ждёт: ${inc.filter(x => x.s == "PENDING" && Date.now() < x.t).length}.` : "Войдите, чтобы видеть статистику, приглашения и управлять 3D-моделью.";
    const b = ALL.reduce((a, d) => a + d.w + d.l + d.d, 0) / 2 | 0;
    $("#hstats").innerHTML = `<div><b>${ALL.length}</b>участников</div><div><b>${b}</b>батлов сыграно</div><div><b>${top.e}</b>лучший Elo</div><div><b>4 с</b>длится скан</div>`;
    const all = [...revs(), ...REV0];
    $("#revs").innerHTML = all.map(x => `<article class="card rev"><div class="rh"><b>${esc(x.n)}</b>${stars(x.r)}</div><p>${esc(x.t)}</p><p class="m">${esc(x.d)}</p></article>`).join("");
    if (!me) { $("#rvf").innerHTML = `<p class="m">Оставлять отзывы могут только зарегистрированные участники.</p><p style="margin-top:.6rem"><button class="btn p" id="rvl">Войти</button></p>`; $("#rvl").onclick = openLogin; return }
    $("#rvf").innerHTML = `<p class="m">Вы пишете как ${esc(me.n)}.</p><div class="rate" role="radiogroup" aria-label="Оценка">${[1, 2, 3, 4, 5].map(i => `<button type="button" class="star${i <= rate ? " on" : ""}" role="radio" aria-checked="${i == rate}" aria-label="${i} из 5" data-r="${i}">★</button>`).join("")}</div>
<label for="rvt">Текст отзыва</label><textarea id="rvt" rows="3" maxlength="300" placeholder="Что понравилось, что улучшить"></textarea><div class="err" id="rverr"></div><button class="btn p" id="rvs">Отправить отзыв</button>`;
    $$("#rvf [data-r]").forEach(b => b.onclick = () => { rate = +b.dataset.r; const t = $("#rvt").value; home(); $("#rvt").value = t });
    $("#rvs").onclick = () => {
        const t = $("#rvt").value.trim(); if (t.length < 10) { $("#rverr").textContent = "Напишите хотя бы 10 символов."; return }
        const l = revs(); l.unshift({ n: me.n, r: rate, t, d: new Date().toLocaleDateString("ru-RU") }); localStorage.setItem(RK, JSON.stringify(l)); rate = 5; home(); toast("Спасибо! Отзыв опубликован.")
    }
}
 
/* mock: сколько участников «в сети» */
const onl = () => { const el = $("#onl"); if (el) el.textContent = 9 + Math.floor(Math.random() * 8) }; onl(); setInterval(onl, 5000);
 
acts(); route(); lay();
 