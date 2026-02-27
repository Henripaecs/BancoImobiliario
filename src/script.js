let jogadores = [];
let estadoAtual = 'SETUP'; 
let operacaoTipo = ''; 
let bufferInput = '';
let transacaoTemp = { origem: null, destino: null, valor: 0 };

window.onload = function() {
    setTimeout(() => {
        const qtd = prompt("Quantos jogadores?", "4");
        if(!qtd) return; // Cancela se não inserir
        
        const saldo = prompt("Saldo inicial?", "2500000");
        if(!saldo) return;

        const listaHtml = document.getElementById('lista-cartoes');
        listaHtml.innerHTML = ''; // Limpa a lista
        
        for(let i=0; i<parseInt(qtd); i++) {
            let nome = prompt(`Nome do Jogador ${i+1}:`, `JOG ${i+1}`);
            if (!nome) nome = `JOG ${i+1}`;
            
            jogadores.push({ id: i+1, nome: nome.toUpperCase(), saldo: parseInt(saldo) });
            
            // Adiciona nome dos jogadores
            listaHtml.innerHTML += `<div class="card-item">💳 ${i+1}: ${nome.substring(0, 10).toUpperCase()}</div>`;
        }
        
        estadoAtual = 'IDLE';
        updateScreen("PRONTO PARA JOGAR", "");
    }, 500);
};

// displey
const displayMain = document.getElementById('display-text');
const displayInput = document.getElementById('display-input');
const statusMode = document.getElementById('status-mode');

function updateScreen(msg, inputVal) {
    displayMain.innerHTML = msg.replace(/\n/g, "<br>");
    displayInput.innerText = inputVal ? `R$ ${inputVal}` : "_";
}

// teclas
function pressNum(num) {
    if (estadoAtual === 'IDLE' || estadoAtual === 'SHOW_SALDO') return;
    
    if (bufferInput.length < 9) {
        bufferInput += num;
        if (estadoAtual === 'INPUT_VALUE') {
            displayInput.innerText = `R$ ${parseInt(bufferInput).toLocaleString('pt-BR')}`;
        } else {
            displayInput.innerText = bufferInput;
        }
    }
}

function clearInput() {
    bufferInput = '';
    displayInput.innerText = "_";
}

function resetOperation() {
    estadoAtual = 'IDLE';
    bufferInput = '';
    operacaoTipo = '';
    transacaoTemp = {};
    statusMode.innerText = "LIVRE";
    updateScreen("SELECIONE UMA\nOPERAÇÃO", "");
}

// comandos
function setMode(mode) {
    resetOperation();
    operacaoTipo = mode;
    statusMode.innerText = mode;

    if (mode === 'SALDO') {
        estadoAtual = 'INPUT_PLAYER';
        updateScreen("CONSULTA SALDO\nDIGITE Nº CARTÃO:", "");
    } 
    else if (mode === 'PAGAR') {
        estadoAtual = 'INPUT_PLAYER';
        updateScreen("PAGAR AO BANCO\nQUEM PAGA? (Nº):", ""); 
    }
    else if (mode === 'RECEBER') {
        estadoAtual = 'INPUT_PLAYER';
        updateScreen("RECEBER BANCO\nQUEM RECEBE? (Nº):", ""); 
    }
    else if (mode === 'TRANSF') {
        estadoAtual = 'INPUT_PLAYER_ORIGEM';
        updateScreen("TRANSFERÊNCIA\nQUEM PAGA? (Nº):", ""); 
    }
}

function confirmAction() {
    if (operacaoTipo === 'SALDO' && estadoAtual === 'INPUT_PLAYER') {
        const id = parseInt(bufferInput);
        const jog = jogadores.find(j => j.id === id);
        if (jog) {
            updateScreen(`SALDO ${jog.nome}\n$ ${jog.saldo.toLocaleString('pt-BR')}`, "");
            estadoAtual = 'SHOW_SALDO';
        } else {
            updateScreen("ERRO:\nJOGADOR NÃO EXISTE", "");
        }
        bufferInput = '';
        return;
    }

    if (estadoAtual.includes('INPUT_PLAYER')) {
        const id = parseInt(bufferInput);
        const jog = jogadores.find(j => j.id === id);
        
        if (!jog) {
            alert("Jogador inválido"); 
            clearInput(); 
            return; 
        }

        if (estadoAtual === 'INPUT_PLAYER') {
            if (operacaoTipo === 'PAGAR') transacaoTemp.origem = jog;
            if (operacaoTipo === 'RECEBER') transacaoTemp.destino = jog;
            
            estadoAtual = 'INPUT_VALUE';
            bufferInput = '';
            updateScreen(`${operacaoTipo}\nQUAL VALOR?`, "");
        }
       else if (estadoAtual === 'INPUT_PLAYER_ORIGEM') {
            transacaoTemp.origem = jog;
            estadoAtual = 'INPUT_PLAYER_DESTINO';
            bufferInput = '';
            updateScreen(`DE: ${jog.nome}\nPARA QUEM? (Nº):`, ""); 
        }
        else if (estadoAtual === 'INPUT_PLAYER_DESTINO') {
            transacaoTemp.destino = jog;
            estadoAtual = 'INPUT_VALUE';
            bufferInput = '';
            updateScreen(`TRANSF. PARA ${jog.nome}\nQUAL VALOR?`, "");
        }
        return;
    }

    if (estadoAtual === 'INPUT_VALUE') {
        const valor = parseInt(bufferInput);
        if (!valor || valor <= 0) return;

        let sucesso = false;
        let msgLog = "";

        if (operacaoTipo === 'PAGAR') {
            if (transacaoTemp.origem.saldo >= valor) {
                transacaoTemp.origem.saldo -= valor;
                sucesso = true;
                msgLog = `${transacaoTemp.origem.nome} PAGOU $${valor} AO BANCO`;
            } else {
                updateScreen("SALDO INSUFICIENTE!", "");
            }
        }
        else if (operacaoTipo === 'RECEBER') {
            transacaoTemp.destino.saldo += valor;
            sucesso = true;
            msgLog = `${transacaoTemp.destino.nome} RECEBEU $${valor} DO BANCO`;
        }
        else if (operacaoTipo === 'TRANSF') {
            if (transacaoTemp.origem.saldo >= valor) {
                transacaoTemp.origem.saldo -= valor;
                transacaoTemp.destino.saldo += valor;
                sucesso = true;
                msgLog = `${transacaoTemp.origem.nome} > ${transacaoTemp.destino.nome}: $${valor}`;
            } else {
                updateScreen("SALDO INSUFICIENTE!", "");
            }
        }

        if (sucesso) {
            updateScreen("APROVADA!\nRETIRE O RECIBO", "");
            adicionarLog(msgLog);
            
            togglePaper(true);
            setTimeout(() => resetOperation(), 2000);
        }
    }
}

// recibo
function adicionarLog(texto) {
    const div = document.getElementById('historico-papel');
    const data = new Date();
    const hora = data.getHours() + ":" + data.getMinutes().toString().padStart(2, '0');
    
    const item = document.createElement('div');
    item.className = 'log-item';
    item.innerHTML = `<span>${hora}</span> <span>${texto}</span>`;
    
    div.insertBefore(item, div.children[1]);
}

function togglePaper(forceShow = false) {
    const paper = document.querySelector('.receipt');
    if (forceShow) {
        paper.classList.add('active');
        setTimeout(() => paper.classList.remove('active'), 3000);
    } else {
        paper.classList.toggle('active');
    }
}