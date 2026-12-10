/* AnalisaMega — lê dados/<loteria>.json (gerado por scripts/atualizar.py) e desenha a página. */
(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const raiz = document.documentElement;
  const fmt = new Intl.NumberFormat('pt-BR');
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const dd = (n) => String(n).padStart(2, '0');

  const cache = {};
  const estado = {
    loteria: new URLSearchParams(location.search).get('loteria') === 'lotofacil' ? 'lotofacil' : 'megasena',
    metrica: 'frequencia',
    estilo: 'equilibrado',
    selecionado: null,
    dados: null,
    jogo: []
  };

  async function carregar(loteria) {
    if (!cache[loteria]) {
      const r = await fetch(`dados/${loteria}.json`, { cache: 'no-cache' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      cache[loteria] = await r.json();
    }
    return cache[loteria];
  }

  const bola = (n) => `<li class="bola">${dd(n)}</li>`;

  /* ---------- hero e KPIs ---------- */
  function desenharTopo(d) {
    const u = d.ultimo;
    $('#nome-loteria').textContent = d.nome;
    $('#concurso').textContent = `#${u.concurso}`;
    $('#data-ultimo').textContent = `Sorteio de ${u.data}`;
    $('#bolas-ultimo').innerHTML = u.dezenas
      .map((n, i) => `<li class="bola entra" style="animation-delay:${i * 60}ms">${dd(n)}</li>`).join('');

    $('#proximo').hidden = !u.dataProximo;
    $('#prox-data').textContent = u.dataProximo ? `#${u.proximoConcurso ?? u.concurso + 1} · ${u.dataProximo}` : '—';
    $('#prox-valor').textContent = u.estimativaProximo ? moeda.format(u.estimativaProximo) : '—';
    $('#selo-acumulou').hidden = !u.acumulado;

    const nums = d.numeros;
    const mais = nums.reduce((a, b) => (b.frequencia > a.frequencia ? b : a));
    const menos = nums.reduce((a, b) => (b.frequencia < a.frequencia ? b : a));
    const atraso = nums.reduce((a, b) => (b.atraso > a.atraso ? b : a));
    $('#k-total').textContent = fmt.format(d.totalSorteios);
    $('#k-desde').textContent = `concursos 1 a ${fmt.format(u.concurso)}`;
    $('#k-mais').textContent = dd(mais.numero);
    $('#k-mais-x').textContent = `${fmt.format(mais.frequencia)} vezes`;
    $('#k-menos').textContent = dd(menos.numero);
    $('#k-menos-x').textContent = `${fmt.format(menos.frequencia)} vezes`;
    $('#k-atraso').textContent = dd(atraso.numero);
    $('#k-atraso-x').textContent = atraso.atraso === 1 ? 'há 1 concurso' : `há ${atraso.atraso} concursos`;
  }

  /* ---------- volante ---------- */
  function desenharVolante(d) {
    const m = estado.metrica;
    const vals = d.numeros.map((n) => n[m]);
    const min = Math.min(...vals), max = Math.max(...vals);
    $('.janela').textContent = d.janelaRecentes;
    $('#escala-min').textContent = m === 'atraso' ? 'saiu agora' : 'menos';
    $('#escala-max').textContent = m === 'atraso' ? 'mais atrasado' : 'mais';

    $('#volante').innerHTML = d.numeros.map((n) => {
      const i = max === min ? 0.5 : (n[m] - min) / (max - min);
      const sel = estado.selecionado === n.numero;
      return `<button class="cel${i > 0.55 ? ' forte' : ''}" role="gridcell" style="--i:${i.toFixed(3)}"
        data-n="${n.numero}" aria-selected="${sel}" aria-label="Número ${n.numero}">${dd(n.numero)}</button>`;
    }).join('');
  }

  function desenharDetalhe(d) {
    const n = d.numeros.find((x) => x.numero === estado.selecionado);
    if (!n) return;
    const ordem = [...d.numeros].sort((a, b) => b.frequencia - a.frequencia);
    const pos = ordem.findIndex((x) => x.numero === n.numero) + 1;
    const esperadoRec = (d.janelaRecentes * d.dezenasPorJogo) / d.maiorNumero;
    const sinal = n.desvio >= 0 ? '+' : '';
    $('#detalhe').innerHTML = `
      <div class="det-topo">
        <div class="bola entra">${dd(n.numero)}</div>
        <div><p>${pos}º mais sorteado</p><b>${fmt.format(n.frequencia)} vezes</b></div>
      </div>
      <ul class="det-lista">
        <li><span>Em todos os sorteios</span><b>${n.percentual.toLocaleString('pt-BR')}%</b></li>
        <li><span>Comparado ao esperado</span><b class="${n.desvio >= 0 ? 'pos' : 'neg'}">${sinal}${n.desvio.toLocaleString('pt-BR')}%</b></li>
        <li><span>Nos últimos ${d.janelaRecentes}</span><b>${n.recentes}× <small>(esperado ${esperadoRec.toFixed(1).replace('.', ',')})</small></b></li>
        <li><span>Última vez</span><b>#${n.ultimoConcurso}</b></li>
        <li><span>Atraso</span><b>${n.atraso === 0 ? 'saiu no último' : `${n.atraso} concurso${n.atraso > 1 ? 's' : ''}`}</b></li>
      </ul>`;
    $$('.barras .b').forEach((b) => b.classList.toggle('sel', +b.dataset.n === n.numero));
  }

  function selecionar(num) {
    estado.selecionado = num;
    $$('.cel').forEach((c) => c.setAttribute('aria-selected', String(+c.dataset.n === num)));
    desenharDetalhe(estado.dados);
  }

  /* ---------- rankings ---------- */
  function ranking(el, lista, valor, rotulo) {
    const max = Math.max(...lista.map(valor));
    el.innerHTML = lista.map((n, i) => `
      <li><span class="pos-n">${i + 1}</span><span class="bola">${dd(n.numero)}</span>
        <span class="trilho"><i data-w="${(valor(n) / max * 100).toFixed(1)}"></i></span>
        <span class="val">${rotulo(n)}</span></li>`).join('');
  }

  function desenharRankings(d) {
    const porFreq = [...d.numeros].sort((a, b) => b.frequencia - a.frequencia);
    ranking($('#r-quentes'), porFreq.slice(0, 5), (n) => n.frequencia, (n) => `${fmt.format(n.frequencia)}×`);
    ranking($('#r-frios'), porFreq.slice(-5).reverse(), (n) => n.frequencia, (n) => `${fmt.format(n.frequencia)}×`);
    const atrasados = [...d.numeros].sort((a, b) => b.atraso - a.atraso).slice(0, 5);
    ranking($('#r-atrasados'), atrasados, (n) => n.atraso, (n) => `${n.atraso} conc.`);
  }

  /* ---------- barras ---------- */
  function desenharBarras(d) {
    const esperado = (d.totalSorteios * d.dezenasPorJogo) / d.maiorNumero;
    const max = Math.max(...d.numeros.map((n) => n.frequencia), esperado);
    const min = Math.min(...d.numeros.map((n) => n.frequencia), esperado);
    const piso = Math.max(0, min - (max - min) * 0.6); // zoom: as diferenças ficam visíveis
    const h = (v) => ((v - piso) / (max - piso) * 100).toFixed(2);
    $('#esperado').textContent = fmt.format(Math.round(esperado));
    $('#barras').innerHTML = d.numeros.map((n) => `
      <div class="b" data-n="${n.numero}"><i data-h="${h(n.frequencia)}"></i>
        <span class="dica">${dd(n.numero)}: ${fmt.format(n.frequencia)}×</span></div>`).join('') +
      `<div class="esperado" style="bottom:${h(esperado)}%"></div>`;
  }

  /* ---------- pares e últimos ---------- */
  function desenharPares(d) {
    const ent = Object.entries(d.paresPorSorteio);
    const max = Math.max(...ent.map(([, v]) => v));
    $('#soma-media').textContent = d.somaMedia.toLocaleString('pt-BR');
    $('#pares').innerHTML = ent.map(([k, v]) => `
      <div><span>${k} par${k === '1' ? '' : 'es'}</span><i data-w="${(v / max * 100).toFixed(1)}"></i>
      <b>${(v / d.totalSorteios * 100).toFixed(1).replace('.', ',')}%</b></div>`).join('');
  }

  function desenharUltimos(d) {
    $('#ultimos').innerHTML = d.ultimosResultados.slice(0, 7).map((r) => `
      <li><div><b>#${r.concurso}</b><small>${r.data}</small></div>
      <ol class="bolas">${r.dezenas.map(bola).join('')}</ol></li>`).join('');
  }

  /* ---------- gerador ---------- */
  const ESTILOS = {
    equilibrado: 'Os números mais sorteados têm um pouco mais de peso, sem excluir nenhum.',
    quentes: 'Dá mais peso aos números que mais saíram nos últimos sorteios.',
    frios: 'Dá mais peso aos números que estão há mais tempo sem sair.',
    aleatorio: 'Todos os números com a mesma chance, como no sorteio de verdade.'
  };

  function peso(n) {
    switch (estado.estilo) {
      case 'equilibrado': return n.frequencia;
      case 'quentes': return n.recentes + 1;
      case 'frios': return n.atraso + 1;
      default: return 1;
    }
  }

  function sortear(d) {
    const pool = d.numeros.map((n) => ({ num: n.numero, p: peso(n) }));
    const jogo = [];
    while (jogo.length < d.dezenasPorJogo) {
      const total = pool.reduce((s, x) => s + x.p, 0);
      let r = Math.random() * total;
      const idx = pool.findIndex((x) => (r -= x.p) <= 0);
      jogo.push(pool.splice(idx === -1 ? pool.length - 1 : idx, 1)[0].num);
    }
    return jogo.sort((a, b) => a - b);
  }

  function gerar() {
    estado.jogo = sortear(estado.dados);
    $('#bolas-jogo').innerHTML = estado.jogo
      .map((n, i) => `<li class="bola entra" style="animation-delay:${i * 50}ms">${dd(n)}</li>`).join('');
    $('#copiar').disabled = false;
  }

  function limparJogo() {
    estado.jogo = [];
    $('#bolas-jogo').innerHTML = Array.from({ length: estado.dados.dezenasPorJogo }, () => '<li class="bola fantasma">?</li>').join('');
    $('#copiar').disabled = true;
  }

  /* ---------- barras crescem depois de desenhar ---------- */
  function animar() {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      $$('[data-w]').forEach((el) => { el.style.width = el.dataset.w + '%'; });
      $$('[data-h]').forEach((el) => { el.style.height = el.dataset.h + '%'; });
    }));
  }

  /* ---------- troca de loteria ---------- */
  function moverSeletor() {
    const ativo = $(`.seletor button[data-loteria="${estado.loteria}"]`);
    const fundo = $('.seletor-fundo');
    fundo.style.width = ativo.offsetWidth + 'px';
    fundo.style.transform = `translateX(${ativo.offsetLeft}px)`;
  }

  async function mostrar(loteria) {
    estado.loteria = loteria;
    raiz.dataset.loteria = loteria;
    $$('.seletor button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.loteria === loteria)));
    moverSeletor();
    const url = new URL(location.href);
    if (loteria === 'megasena') url.searchParams.delete('loteria'); else url.searchParams.set('loteria', loteria);
    history.replaceState(null, '', url);

    try {
      const d = await carregar(loteria);
      if (estado.loteria !== loteria) return; // trocou de novo enquanto carregava
      estado.dados = d;
      document.title = `AnalisaMega · ${d.nome}`;
      $('#baixar-csv').href = `dados/${loteria}.csv`;
      $('#atualizado').textContent = 'última atualização ' +
        new Date(d.atualizadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
      desenharTopo(d);
      desenharVolante(d);
      desenharRankings(d);
      desenharBarras(d);
      desenharPares(d);
      desenharUltimos(d);
      limparJogo();
      const top = d.numeros.reduce((a, b) => (b.frequencia > a.frequencia ? b : a));
      selecionar(estado.selecionado && estado.selecionado <= d.maiorNumero ? estado.selecionado : top.numero);
      animar();
    } catch (e) {
      console.error(e);
      $('#data-ultimo').textContent = 'Não foi possível carregar os dados. Tente recarregar a página.';
    }
  }

  /* ---------- eventos ---------- */
  $$('.seletor button').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.loteria !== estado.loteria) mostrar(b.dataset.loteria);
  }));

  $('#volante').addEventListener('click', (e) => {
    const c = e.target.closest('.cel');
    if (c) selecionar(+c.dataset.n);
  });
  $('#barras').addEventListener('click', (e) => {
    const b = e.target.closest('.b');
    if (b) selecionar(+b.dataset.n);
  });

  function radios(seletor, chave, aoMudar) {
    $$(seletor).forEach((b) => b.addEventListener('click', () => {
      $$(seletor).forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      estado[chave] = b.dataset[chave];
      aoMudar();
    }));
  }
  radios('[data-metrica]', 'metrica', () => desenharVolante(estado.dados));
  radios('[data-estilo]', 'estilo', () => { $('#estilo-desc').textContent = ESTILOS[estado.estilo]; gerar(); });
  $('#estilo-desc').textContent = ESTILOS[estado.estilo];

  $('#gerar').addEventListener('click', gerar);
  $('#copiar').addEventListener('click', async () => {
    const texto = estado.jogo.map(dd).join(' - ');
    try { await navigator.clipboard.writeText(texto); aviso('Jogo copiado!'); }
    catch { aviso(texto); }
  });

  $('#tema').addEventListener('click', () => {
    const claro = raiz.classList.toggle('claro');
    try { localStorage.setItem('tema', claro ? 'claro' : 'escuro'); } catch { /* modo privado */ }
  });

  let tAviso;
  function aviso(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(tAviso);
    tAviso = setTimeout(() => t.classList.remove('on'), 1800);
  }

  addEventListener('resize', moverSeletor);
  document.fonts?.ready.then(moverSeletor);
  mostrar(estado.loteria);
})();
