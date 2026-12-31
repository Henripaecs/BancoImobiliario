const CORES = ['#d6322c', '#1668c7', '#128a4a', '#c9660a', '#8a45c7', '#11808a'];
const CHAVE = 'maquininha-partida';

let jogadores = [];
let extrato = [];          // { hora, texto }, do mais novo para o mais antigo
let anteriores = [];       // para desfazer
let som = true;
let cadastro = { nomes: ['', '', '', ''], saldo: 2500000 };

let estadoAtual = 'IDLE';
let operacaoTipo = '';
let bufferInput = '';
let transacaoTemp = {};
let voltaIdle, someRecibo;

const el = id => document.getElementById(id);
const dinheiro = v => '$\u00a0' + v.toLocaleString('pt-BR');
const soNumero = t => parseInt(String(t).replace(/\D/g, ''), 10) || 0;
const seguro = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- partida salva no celular ----------
function salvar() {
    try { localStorage.setItem(CHAVE, JSON.stringify({ jogadores, extrato, anteriores, som })); } catch (e) { /* sem armazenamento */ }
}
window.onload = function () {
    try {
        const p = JSON.parse(localStorage.getItem(CHAVE));
        if (p) ({ jogadores, extrato, anteriores, som } = p);
    } catch (e) { /* começa do zero */ }
    if (jogadores.length) iniciar(); else mostrarCadastro();
};

// ---------- cadastro ----------
function mostrarCadastro() {
    el('jogo').hidden = true;
    const f = el('cadastro');
    f.hidden = false;
    f.innerHTML = `<h1>Quem vai jogar?</h1>
        ${cadastro.nomes.map((n, i) => `<label class="nome"><b style="--cor:${CORES[i]}">${i + 1}</b>
            <input maxlength="9" autocomplete="off" placeholder="JOG ${i + 1}" aria-label="Nome do jogador ${i + 1}" value="${seguro(n)}" oninput="cadastro.nomes[${i}]=this.value"></label>`).join('')}
        <div class="par">
            <button type="button" class="botao" ${cadastro.nomes.length < 3 ? 'disabled' : ''} onclick="cadastro.nomes.pop();mostrarCadastro()">− Jogador</button>
            <button type="button" class="botao" ${cadastro.nomes.length > 5 ? 'disabled' : ''} onclick="cadastro.nomes.push('');mostrarCadastro()">+ Jogador</button>
        </div>
        <label>Saldo inicial
            <input inputmode="numeric" value="${cadastro.saldo.toLocaleString('pt-BR')}" oninput="cadastro.saldo=soNumero(this.value);this.value=cadastro.saldo?cadastro.saldo.toLocaleString('pt-BR'):''" required></label>
        <button class="botao verde">Ligar a maquininha</button>`;
    f.onsubmit = e => {
        e.preventDefault();
        jogadores = cadastro.nomes.map((n, i) => ({ id: i + 1, nome: (n.trim() || `JOG ${i + 1}`).toUpperCase(), saldo: cadastro.saldo }));
        extrato = []; anteriores = [];
        salvar(); iniciar();
    };
}

function iniciar() {
    el('cadastro').hidden = true;
    el('jogo').hidden = false;
    el('btn-som').textContent = som ? '🔊' : '🔇';
    resetOperation();
}

// ---------- display ----------
function updateScreen(msg, inputVal, tipo) {
    el('display-text').innerHTML = seguro(msg).replace(/\n/g, '<br>');
    el('display-input').innerText = inputVal || '_';
    document.querySelector('.lcd').className = 'lcd ' + (tipo || '');
}

function mostrarCartoes() {
    const escolhe = estadoAtual.includes('INPUT_PLAYER');
    el('lista-cartoes').className = 'card-labels' + (jogadores.length < 5 ? ' poucos' : '') + (escolhe ? ' usar' : '');
    el('lista-cartoes').innerHTML = jogadores.map((j, i) =>
        `<button class="card-item" style="--cor:${CORES[i]}" onclick="usarCartao(${j.id})" ${escolhe && j.id === transacaoTemp.origem ? 'disabled' : ''}><b>${j.id}</b><span>${seguro(j.nome)}</span></button>`).join('');
    document.querySelectorAll('.btn-cmd').forEach(b => b.classList.toggle('ativo', b.dataset.modo === operacaoTipo));
    el('btn-desfazer').disabled = !anteriores.length;
}

// ---------- som ----------
let audio;
function bip(freq, ms, espera) {
    if (!som) return;
    try {
        audio = audio || new (window.AudioContext || window.webkitAudioContext)();
        audio.resume();
        const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + (espera || 0) / 1000;
        o.type = 'square'; o.frequency.value = freq; g.gain.value = 0.04;
        o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + ms / 1000);
    } catch (e) { /* aparelho sem som */ }
}
function alternarSom() { som = !som; el('btn-som').textContent = som ? '🔊' : '🔇'; bip(1200, 60); salvar(); }

function erro(msg, embaixo) {
    updateScreen(msg, embaixo, 'erro');
    bip(220, 260);
}

// ---------- teclas ----------
function pressNum(num) {
    bip(1200, 40);
    // número do cartão: um toque basta
    if (estadoAtual.includes('INPUT_PLAYER')) return usarCartao(Number(num));
    if (estadoAtual !== 'INPUT_VALUE') return;

    const novo = String(parseInt(bufferInput + num, 10) || '');
    if (novo.length > 9) return;
    bufferInput = novo;
    pedirValor();
}

function clearInput() {
    bip(800, 40);
    if (estadoAtual !== 'INPUT_VALUE') return;
    bufferInput = bufferInput.slice(0, -1);   // apaga só o último número
    pedirValor();
}

function resetOperation() {
    clearTimeout(voltaIdle);
    estadoAtual = 'IDLE';
    bufferInput = '';
    operacaoTipo = '';
    transacaoTemp = {};
    el('status-mode').innerText = 'LIVRE';
    updateScreen('SELECIONE UMA\nOPERAÇÃO', '');
    mostrarCartoes();
}

// ---------- comandos ----------
const PERGUNTA = {
    SALDO: 'VER SALDO\nDE QUEM?',
    PAGAR: 'PAGAR AO BANCO\nQUEM PAGA?',
    RECEBER: 'RECEBER DO BANCO\nQUEM RECEBE?',
    TRANSF: 'TRANSFERÊNCIA\nQUEM PAGA?'
};
function setMode(mode) {
    resetOperation();
    bip(1000, 50);
    operacaoTipo = mode;
    el('status-mode').innerText = mode;
    estadoAtual = mode === 'TRANSF' ? 'INPUT_PLAYER_ORIGEM' : 'INPUT_PLAYER';
    updateScreen(PERGUNTA[mode], '');
    mostrarCartoes();
}

const achar = id => jogadores.find(j => j.id === id);

function usarCartao(id) {
    if (!estadoAtual.includes('INPUT_PLAYER')) {
        if (estadoAtual === 'INPUT_VALUE') return;
        return updateScreen('ANTES, ESCOLHA\nPAGAR, RECEBER,\nTRANSF. OU SALDO', '');
    }
    const jog = achar(id);
    if (!jog) return erro(`CARTÃO ${id}\nNÃO EXISTE`);
    bip(1500, 60);

    if (operacaoTipo === 'SALDO') {
        // continua em SALDO: dá para tocar em outro cartão em seguida
        return updateScreen(`SALDO\n${jog.nome}`, dinheiro(jog.saldo));
    }
    if (estadoAtual === 'INPUT_PLAYER_ORIGEM') {
        transacaoTemp.origem = id;
        estadoAtual = 'INPUT_PLAYER_DESTINO';
        updateScreen(`${jog.nome} PAGA\nPARA QUEM?`, '');
        return mostrarCartoes();
    }
    if (estadoAtual === 'INPUT_PLAYER_DESTINO') {
        if (id === transacaoTemp.origem) return erro('ESCOLHA OUTRO\nCARTÃO');
        transacaoTemp.destino = id;
    } else if (operacaoTipo === 'PAGAR') transacaoTemp.origem = id;
    else transacaoTemp.destino = id;

    estadoAtual = 'INPUT_VALUE';
    mostrarCartoes();
    pedirValor();
}

function pedirValor() {
    const de = achar(transacaoTemp.origem), para = achar(transacaoTemp.destino);
    const quem = de && para ? `${de.nome} PAGA\n${para.nome}` : de ? `${de.nome}\nPAGA AO BANCO` : `${para.nome}\nRECEBE DO BANCO`;
    updateScreen(quem, bufferInput ? dinheiro(Number(bufferInput)) : 'QUAL VALOR?');
}

function confirmAction() {
    if (estadoAtual !== 'INPUT_VALUE') return;
    const valor = Number(bufferInput);
    if (!valor) return erro('DIGITE O VALOR');

    const de = achar(transacaoTemp.origem), para = achar(transacaoTemp.destino);
    if (de && de.saldo < valor) {
        bufferInput = '';   // pode digitar outro valor ou cancelar
        return erro(`SALDO INSUFICIENTE\n${de.nome} SÓ TEM`, dinheiro(de.saldo));
    }

    anteriores.push({ saldos: jogadores.map(j => j.saldo), extrato: extrato.length });
    if (anteriores.length > 50) anteriores.shift();
    if (de) de.saldo -= valor;
    if (para) para.saldo += valor;

    const texto = de && para ? `${de.nome} > ${para.nome}: ${dinheiro(valor)}`
        : de ? `${de.nome} PAGOU ${dinheiro(valor)} AO BANCO` : `${para.nome} RECEBEU ${dinheiro(valor)} DO BANCO`;
    adicionarLog(texto);
    salvar();

    const saldos = [de, para].filter(Boolean).map(j => `${j.nome}: ${dinheiro(j.saldo)}`).join('\n');
    estadoAtual = 'IDLE'; operacaoTipo = '';
    updateScreen(`APROVADA!\n${saldos}`, '', 'ok');
    el('status-mode').innerText = 'LIVRE';
    mostrarCartoes();
    mostrarRecibo();
    bip(1300, 90); bip(1750, 160, 120);
    voltaIdle = setTimeout(resetOperation, 5000);
}

// ---------- recibo e extrato ----------
function adicionarLog(texto) {
    const d = new Date();
    extrato.unshift({ hora: d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'), texto });
}
const linha = l => `<div class="log-item"><span>${l.hora}</span><span>${seguro(l.texto)}</span></div>`;

function mostrarRecibo() {
    el('recibo').innerHTML = `<div class="recibo-titulo">RECIBO</div>${linha(extrato[0])}`;
    el('recibo').classList.add('active');
    clearTimeout(someRecibo);
    someRecibo = setTimeout(() => el('recibo').classList.remove('active'), 5000);
}

function abrirJanela(html) { el('janela').innerHTML = html; el('fundo').hidden = false; el('janela').focus(); }
function fecharJanela() { el('fundo').hidden = true; }
document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharJanela(); });

function abrirExtrato() {
    bip(1000, 50);
    abrirJanela(`<h2>EXTRATO</h2><div class="lista">${extrato.map(linha).join('') || '<p>Nenhuma operação ainda.</p>'}</div>
        <button class="botao" onclick="fecharJanela()">Fechar</button>`);
}

function desfazerUltima() {
    const a = anteriores.pop();
    if (!a) return;
    const texto = extrato[0].texto;
    jogadores.forEach((j, i) => { j.saldo = a.saldos[i]; });
    extrato.splice(0, extrato.length - a.extrato);
    salvar(); resetOperation();
    el('recibo').classList.remove('active');
    bip(800, 90);
    updateScreen(`DESFEITO\n${texto}`, '');
}

function perguntarNova() {
    abrirJanela(`<h2>NOVA PARTIDA?</h2><p>Os saldos e o extrato desta partida serão apagados.</p>
        <button class="botao vermelho" onclick="novaPartida()">Apagar e começar outra</button>
        <button class="botao" onclick="fecharJanela()">Voltar</button>`);
}
function novaPartida() {
    cadastro.nomes = jogadores.map(j => /^JOG \d$/.test(j.nome) ? '' : j.nome);
    jogadores = []; extrato = []; anteriores = [];
    salvar(); fecharJanela(); resetOperation(); mostrarCadastro();
}
