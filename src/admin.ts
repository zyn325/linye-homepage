import type { ActivityStats } from '../shared/activity';
import type { AdminStats, AdminPlayers } from '../shared/accounts';
import { excludeBrowser } from './activity';
export function mountAdmin(openLogin: () => void) {
  const host = document.createElement('section'); host.id = 'admin-page'; host.className = 'admin-page hidden';
  host.innerHTML = `<div class="admin-heading"><div><p class="eyebrow">制作者专属</p><h1>看看，有多少人来了。</h1></div><button id="admin-refresh" class="text-button">刷新数据 ↻</button></div>
  <p class="form-note">按北京时间更新 · 游玩数据包含游客，已排除制作者账号</p><p id="admin-error" class="form-error" role="alert"></p><button id="admin-login" class="primary hidden">登录制作者账号</button>
  <div id="admin-data" class="hidden">
  <section class="activity">
    <div class="admin-chart-heading"><h2>实际游玩</h2><select id="activity-range" aria-label="统计时段"><option value="week">近 7 天</option><option value="today">今天</option></select></div>
    <p id="activity-notice" class="form-note"></p>
    <div id="activity-metrics" class="admin-metrics"></div>
    <p id="activity-speed" class="form-note"></p>
    <p id="activity-return"></p>
    <div class="admin-daily channel-data"><h3>从哪里来 · 近 7 天首次来源</h3>
    <table><thead><tr><th>渠道</th><th>访问</th><th>试玩</th><th>完成试玩</th><th>练习选格</th><th>提交练习</th><th>通过练习</th><th>落子</th><th>完赛</th><th>点登录</th><th>答题</th><th>解开</th><th>≥2题</th></tr></thead><tbody id="activity-channels"></tbody></table></div>
    <details class="admin-daily"><summary>查看每日游玩</summary><table><thead><tr><th>日期</th><th>访问</th><th>答题</th><th>落子</th><th>游客</th><th>完赛</th></tr></thead><tbody id="activity-days"></tbody></table></details>
    <p class="form-note">北京时间，按浏览器去重估算。试玩按新手演示首次放镜计算，完成试玩指走到获胜示例。练习指免注册的四镜题，答题指登录后的正式残局。点登录指从残局点击登录挑战，≥2题指解开至少两道不同的题。游客指曾以游客身份落子的浏览器。正式对局亲手落镜才计入游玩，完赛包含认输与和棋。同局两位好友算一局。关闭统计、离线或切换设备会影响结果。仅统计升级后的活动。</p>
  </section><h2>账号注册</h2><p class="form-note" id="admin-others"></p><div class="admin-metrics"><article><span>总账号数（含制作者）</span><strong id="admin-total">—</strong></article><article><span>今日新增</span><strong id="admin-today">—</strong></article><article><span>近 7 天新增</span><strong id="admin-week">—</strong></article></div>
  <div class="admin-chart-heading"><h2>近 30 天注册趋势</h2><span>包含今天</span></div><div id="admin-chart" role="img" aria-label="近30天每日注册人数"></div><p id="admin-empty" class="form-note hidden">这段时间还没有新注册，发布视频后再来看看。</p>
  <details class="admin-daily"><summary>查看每日明细</summary><table><thead><tr><th>日期</th><th>新增人数</th></tr></thead><tbody id="admin-daily"></tbody></table></details>
  <section class="admin-players"><h2>注册玩家</h2><p class="form-note">玩家 ID 是账号的唯一编号。注册时间按北京时间显示。</p><table><thead><tr><th>用户名</th><th>玩家 ID</th><th>注册时间</th></tr></thead><tbody id="admin-players"></tbody></table><p id="admin-players-empty" class="form-note hidden">还没有注册玩家。</p><button id="admin-more" class="text-button hidden">加载更多玩家</button></section>
  <p class="form-note">总数包含已注册的制作者账号及验收测试账号；此处不等于访问或游玩人数。</p><p id="admin-updated" class="form-note"></p></div>`;
  document.querySelector('main')!.append(host);
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => host.querySelector<T>(q)!;
  let busy = false, visible = false, generation = 0, nextCursor: string | null = null, loadingMore = false;
  function renderPlayers(data: AdminPlayers, append = false) {
    const rows = data.players.map(player => {
      const row = document.createElement('tr');
      for (const value of [player.username, player.id, new Date(player.createdAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })]) {
        const cell = document.createElement('td'); cell.textContent = value; row.append(cell);
      }
      return row;
    });
    if (append) $('#admin-players').append(...rows); else $('#admin-players').replaceChildren(...rows);
    nextCursor = data.nextCursor;
    $('#admin-more').classList.toggle('hidden', !nextCursor);
    $('#admin-players-empty').classList.toggle('hidden', !!$('#admin-players').children.length);
  }
  async function request<T>(path: string): Promise<T> {
    const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(20000) });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.message || '加载失败，请重试'), { status: response.status });
    return data;
  }
  function render(stats: AdminStats) {
    $('#admin-others').textContent = '除制作者外共 ' + Math.max(0, stats.total - 1) + ' 个账号，可能包含测试账号。';
    $('#admin-total').textContent = String(stats.total); $('#admin-today').textContent = String(stats.today); $('#admin-week').textContent = String(stats.last7Days);
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 960 240');
    const peak = Math.max(1, ...stats.daily.map(day => day.count));
    const max = Math.ceil(peak / 3) * 3;
    for (let i = 0; i < 4; i++) {
      const line = document.createElementNS(ns, 'line'), y = 20 + i * 60;
      for (const [key, value] of Object.entries({ x1: 42, x2: 945, y1: y, y2: y, stroke: '#344042' })) line.setAttribute(key, String(value)); svg.append(line);
      const label = document.createElementNS(ns, 'text'); label.setAttribute('x', '3'); label.setAttribute('y', String(y + 4)); label.setAttribute('fill', '#96a4a2'); label.setAttribute('font-size', '12'); label.textContent = String(max * (3 - i) / 3); svg.append(label);
    }
    stats.daily.forEach((day, index) => {
      const x = 47 + index * 30, height = day.count / max * 180;
      const rect = document.createElementNS(ns, 'rect');
      for (const [key, value] of Object.entries({ x, y: 200 - height, width: 19, height: Math.max(day.count ? 2 : 0, height), fill: index === 29 ? '#f07867' : '#e8c995', rx: 2 })) rect.setAttribute(key, String(value));
      const title = document.createElementNS(ns, 'title'); title.textContent = `${day.date}：${day.count} 人`; rect.append(title); svg.append(rect);
      if ([0, 7, 14, 21, 29].includes(index)) { const label = document.createElementNS(ns, 'text'); label.setAttribute('x', String(x + 9)); label.setAttribute('y', '225'); label.setAttribute('text-anchor', 'middle'); label.setAttribute('fill', '#96a4a2'); label.setAttribute('font-size', '12'); label.textContent = day.date.slice(5); svg.append(label); }
    });
    $('#admin-chart').replaceChildren(svg); $('#admin-chart').setAttribute('aria-label', stats.daily.map(day => `${day.date}：${day.count} 人`).join('；'));
    $('#admin-empty').classList.toggle('hidden', stats.daily.some(day => day.count > 0));
    $('#admin-daily').replaceChildren(...stats.daily.slice().reverse().map(day => { const row = document.createElement('tr'); for (const value of [day.date, String(day.count)]) { const cell = document.createElement('td'); cell.textContent = value; row.append(cell); } return row; }));
    $('#admin-updated').textContent = '更新于 ' + new Date(stats.updatedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
  }
  function renderActivity(data: ActivityStats) {
    const range = $<HTMLSelectElement>('#activity-range');
    const today = data.days.at(-1)!;
    const yesterday = data.days.at(-2)!;
    function updateMetrics() {
      const stats = range.value === 'today' ? today : data.week;
      $('#activity-speed').textContent = stats.timed
        ? `首屏加载超过 5 秒的有 ${stats.slow} / ${stats.timed}（${Math.round(100 * stats.slow / stats.timed)}%）。按浏览器首次成功上报的前台加载计，提前离开的访客无法统计。`
        : '等待首屏加载数据';
      const metrics = {
        '访问': stats.visits, '开始试玩': stats.demos, '完成试玩': stats.learned, '练习选格': stats.selected, '提交练习': stats.practiced, '通过练习': stats.cleared,
        '实际落子': stats.players, '其中游客': stats.guests, '完成对局': stats.completed, '至少玩两局': stats.repeat, '分享或复制': stats.shares,
        '人机局数': stats.ai, '好友局数': stats.friend, '尝试答题': stats.tried, '解开题目': stats.solved, '解开至少两题': stats.multi
      };
      $('#activity-metrics').replaceChildren(...Object.entries(metrics).map(([name,count]) => {
        const card = document.createElement('article');
        const label = document.createElement('span'), number = document.createElement('strong');
        label.textContent = name; number.textContent = String(count);
        card.append(label,number);
        return card;
      }));
    }
    range.onchange = updateMetrics;
    updateMetrics();
    $('#activity-return').textContent = '昨天有 ' + yesterday.players + ' 个浏览器下过棋，其中 ' + today.returned + ' 个今天又下了棋。';
    function tableRow(values: (string|number)[]) {
      const row = document.createElement('tr');
      for (const value of values) {
        const cell = document.createElement('td');
        cell.textContent = String(value);
        row.append(cell);
      }
      return row;
    }
    $('#activity-channels').replaceChildren(...data.channels.map(s => tableRow([s.label,s.visits,s.demos,s.learned,s.selected,s.practiced,s.cleared,s.players,s.completed,s.gates,s.tried,s.solved,s.multi])));
    $('#activity-days').replaceChildren(...data.days.slice().reverse().map(s => tableRow([s.date,s.visits,s.tried,s.players,s.guests,s.completed])));
  }
  async function refresh() {
    if (!visible) return;
    const ticket = ++generation; busy = true; $<HTMLButtonElement>('#admin-refresh').disabled = true;
    nextCursor = null; loadingMore = false; $<HTMLButtonElement>('#admin-more').disabled = false; $('#admin-players').replaceChildren();
    $('#admin-error').textContent = ''; $('#admin-data').classList.add('hidden'); $('#admin-login').classList.add('hidden');
    try {
      const [stats, players] = await Promise.all([request<AdminStats>('/api/admin/stats'), request<AdminPlayers>('/api/admin/players')]);
      if (ticket !== generation || !visible) return;
      render(stats); renderPlayers(players); $('#admin-data').classList.remove('hidden');
      $('.activity').classList.add('loading');
      $('#activity-notice').textContent = '正在获取游玩数据…';
      try {
        const synced = await excludeBrowser();
        const activity = await request<ActivityStats>('/api/admin/activity');
        if (ticket !== generation || !visible) return;
        renderActivity(activity);
        $('#activity-notice').textContent = synced
          ? `近 7 天另排除了 ${activity.excluded} 个已识别的制作者浏览器。其他设备或应用内的游客访问仍可能计入。`
          : '本浏览器的历史访问排除失败，请刷新重试。';
        $('.activity').classList.remove('loading');
      } catch {
        if (ticket === generation && visible) $('#activity-notice').textContent = '游玩数据暂时不可用，请刷新重试。';
      }
    } catch (error) { if (ticket === generation && visible) { $('#admin-error').textContent = error instanceof Error ? error.message : '数据加载失败，请检查网络后刷新。'; $('#admin-login').classList.toggle('hidden', (error as { status?: number }).status !== 401); } }
    finally { if (ticket === generation) { busy = false; $<HTMLButtonElement>('#admin-refresh').disabled = false; } }
  }
  $('#admin-refresh').onclick = () => { if (!busy) void refresh(); };
  $('#admin-more').onclick = async () => {
    if (!nextCursor || loadingMore || busy || !visible) return;
    const ticket = generation; loadingMore = true; $<HTMLButtonElement>('#admin-more').disabled = true; $('#admin-error').textContent = '';
    try {
      const data = await request<AdminPlayers>('/api/admin/players?after=' + encodeURIComponent(nextCursor));
      if (ticket === generation && visible) renderPlayers(data, true);
    } catch (error) { if (ticket === generation && visible) { $('#admin-error').textContent = error instanceof Error ? error.message : '加载失败，请重试'; if ([401, 403].includes((error as { status?: number }).status || 0)) { $('#admin-data').classList.add('hidden'); $('#admin-players').replaceChildren(); } } }
    finally { if (ticket === generation) { loadingMore = false; $<HTMLButtonElement>('#admin-more').disabled = false; } }
  };
  $('#admin-login').onclick = openLogin;
  return {
    show() { visible = true; host.classList.remove('hidden'); document.querySelector('#home')!.classList.add('hidden'); document.querySelector('#play')!.classList.add('hidden'); void refresh(); },
    hide() { visible = false; generation++; nextCursor = null; $('#admin-players').replaceChildren(); host.classList.add('hidden'); $('#admin-data').classList.add('hidden'); },
    refresh
  };
}
