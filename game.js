var game = new Phaser.Game(600, 650, Phaser.AUTO, 'game-container', { 
    preload: preload, 
    create: create, 
    update: update 
});

// CONFIGURACIÓN DEL JUEGO
var CONFIG = {
    COLORS: {
        male: { 
            primary: 0x4c7cff, 
            secondary: 0x1c4cff, 
            text: '#4c7cff',
            instruction: '¡HABLA COMO HOMBRE! (Voz grave)'
        },
        female: { 
            primary: 0xff4c9c, 
            secondary: 0xff1c7c, 
            text: '#ff4c9c',
            instruction: '¡HABLA COMO MUJER! (Voz aguda)'
        },
        dark: 0x1e1e2f,
        light: 0x2a2a3f,
        success: 0x4cff7c,
        error: 0xff4c4c
    },
    AUDIO: {
        recordTime: 3000,
        resultDisplayTime: {
            success: 4000,
            error: 3000
        }
    }
};

// VARIABLES GLOBALES
var mediaRecorder = null;
var audioContext = null;
var currentChallenge = null;
var playerScore = 0;
var highScore = 0;
var isRecording = false;
var currentScreen = 'menu';

var menuGroup, gameGroup, resultGroup;
var challengeText, scoreText, timerText, recordButton;
var countdownTimer = null;
var recordingTime = 0;

// VARIABLES DE CONTROL DE AUDIO
var currentAudio = null;
var resultTimer = null;
var audioChunks = [];

// PRELOAD - Cargar recursos
function preload() {
    // Cargar memes (3 éxitos)
    game.load.image('meme_1', 'assets/meme_1.jpg');
    game.load.image('meme_2', 'assets/meme_2.jpg');
    game.load.image('meme_3', 'assets/meme_3.jpg');
    
    // Cargar screamers (3 fallos)
    game.load.image('screamer_1', 'assets/screamer_1.jpg');
    game.load.image('screamer_2', 'assets/screamer_2.jpg');
    game.load.image('screamer_3', 'assets/screamer_3.jpg');
    game.load.image('screamer_4', 'assets/screamer_4.jpg');
    
    // Cargar audios de memes
    game.load.audio('meme_audio_1', 'assets/meme_1.mp3');
    game.load.audio('meme_audio_2', 'assets/meme_2.mp3');
    game.load.audio('meme_audio_3', 'assets/meme_3.mp3');
    
    // Cargar audios de screamers
    game.load.audio('screamer_audio_1', 'assets/screamer_1.mp3');
    game.load.audio('screamer_audio_2', 'assets/screamer_2.mp3');
    game.load.audio('screamer_audio_3', 'assets/screamer_3.mp3');
    game.load.audio('screamer_audio_4', 'assets/screamer_4.mp3');


    // Mostrar texto de carga
    var loadingText = game.add.text(game.world.centerX, game.world.centerY, 'Cargando Voice Mirror...', {
        font: 'bold 20px Arial',
        fill: '#ffffff',
        align: 'center'
    });
    loadingText.anchor.set(0.5);
}

// CREATE - Inicializar juego
function create() {
    game.stage.backgroundColor = CONFIG.COLORS.dark;
    
    // Cargar puntuación máxima
    loadHighScore();
    
    // Crear grupos para las diferentes pantallas
    menuGroup = game.add.group();
    gameGroup = game.add.group();
    resultGroup = game.add.group();
    
    // Configurar audio
    setupAudioSystem();
    
    // Mostrar menú principal
    showMainMenu();
}

// CONFIGURAR SISTEMA DE AUDIO
function setupAudioSystem() {
    try {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
        console.log('Sistema de audio configurado correctamente');
    } catch (error) {
        console.error('Error configurando audio:', error);
    }
}

// DETENER AUDIO ACTUAL
function stopCurrentAudio() {
    if (currentAudio && currentAudio.isPlaying) {
        currentAudio.stop();
        currentAudio = null;
    }
}

// === IMPLEMENTACIÓN DE TU ANÁLISIS MEJORADO ===

function analyzeVoiceGender(audioBlob, callback) {
    var reader = new FileReader();

    reader.onload = function () {
        audioContext.decodeAudioData(reader.result, function (audioBuffer) {
            
            // Tomaremos un solo canal
            let data = audioBuffer.getChannelData(0);
            let sampleRate = audioBuffer.sampleRate;

            // === LIMPIEZA: Normalización ===
let max = 0;
for (let i = 0; i < data.length; i++) {
    const v = Math.abs(data[i]);
    if (v > max) max = v;
}

// Normalización
if (max > 0) {
    for (let i = 0; i < data.length; i++) {
        data[i] = data[i] / max;
    }
}

            // === FILTRO PASA BANDA 75–300 Hz ===
            data = bandpassFilter(data, sampleRate, 75, 300);

            // === FRECUENCIA FUNDAMENTAL ===
            let f0 = estimatePitchACF(data, sampleRate);

            console.log("Frecuencia fundamental detectada:", f0, "Hz");

            // === CLASIFICADOR ROBUSTO ===
            let gender = classifyGender(f0);

            console.log("Género detectado:", gender);
            callback(gender);

        }, function () {
            callback("neutral");
        });
    };

    reader.readAsArrayBuffer(audioBlob);
}


/* ======================================================
   1) FILTRO PASA BANDA (Butterworth simple)
====================================================== */
function bandpassFilter(data, sampleRate, low, high) {
    let filtered = new Float32Array(data.length);

    let RC_low = 1.0 / (2 * Math.PI * low);
    let RC_high = 1.0 / (2 * Math.PI * high);

    let dt = 1.0 / sampleRate;

    let α_low = dt / (RC_low + dt);
    let α_high = RC_high / (RC_high + dt);

    let lowPass = 0;
    let highPass = 0;

    for (let i = 0; i < data.length; i++) {
        lowPass = lowPass + α_high * (data[i] - lowPass);
        highPass = highPass + α_low * (lowPass - highPass);
        filtered[i] = highPass;
    }

    return filtered;
}


/* ======================================================
   2) AUTOCORRELACIÓN MEJORADA PARA OBTENER F0
====================================================== */
function estimatePitchACF(data, sampleRate) {
    const MIN_F = 75;
    const MAX_F = 300;

    let minLag = Math.floor(sampleRate / MAX_F);
    let maxLag = Math.floor(sampleRate / MIN_F);

    let bestLag = -1;
    let bestCorr = 0;

    for (let lag = minLag; lag <= maxLag; lag++) {
        let corr = 0;
        for (let i = 0; i < data.length - lag; i++) {
            corr += data[i] * data[i + lag];
        }
        if (corr > bestCorr) {
            bestCorr = corr;
            bestLag = lag;
        }
    }

    if (bestLag > 0) return sampleRate / bestLag;
    return 0;
}


/* ======================================================
   3) CLASIFICADOR DE GÉNERO MEJORADO
====================================================== */
function classifyGender(f0) {

    if (f0 === 0) return "neutral";

    /* Nuevos rangos probados en estudios:
       Hombres: 70–165 Hz
       Mujeres: 165–255 Hz
    */

    if (f0 < 165) return "male";
    if (f0 > 180) return "female";

    // Zona gris → usar heurísticas
    if (f0 <= 175) return "male";
    return "female";
}


// === FIN DEL ANÁLISIS MEJORADO ===

// MENÚ PRINCIPAL
function showMainMenu() {
    currentScreen = 'menu';
    gameGroup.visible = false;
    resultGroup.visible = false;
    menuGroup.visible = true;
    menuGroup.removeAll(true);
    
    stopCurrentAudio();
    
    var title = game.add.text(game.world.centerX, 150, 'VOICE MIRROR', {
        font: 'bold 48px Arial',
        fill: '#ffffff',
        align: 'center'
    });
    title.anchor.set(0.5);
    menuGroup.add(title);
    
    var subtitle = game.add.text(game.world.centerX, 210, '¿Hombre o Mujer?', {
        font: 'bold 24px Arial',
        fill: '#cccccc',
        align: 'center'
    });
    subtitle.anchor.set(0.5);
    menuGroup.add(subtitle);
    
    var highScoreText = game.add.text(game.world.centerX, 260, 'Mejor Puntuación: ' + highScore, {
        font: '18px Arial',
        fill: '#4c7cff',
        align: 'center'
    });
    highScoreText.anchor.set(0.5);
    menuGroup.add(highScoreText);
    
    var playButton = game.add.graphics();
    playButton.beginFill(CONFIG.COLORS.male.primary);
    playButton.drawRoundedRect(game.world.centerX - 100, 360, 200, 60, 15);
    playButton.endFill();
    playButton.inputEnabled = true;
    playButton.events.onInputDown.add(startGame);
    menuGroup.add(playButton);
    
    var playText = game.add.text(game.world.centerX, 390, 'COMENZAR', {
        font: 'bold 24px Arial',
        fill: '#ffffff',
        align: 'center'
    });
    playText.anchor.set(0.5);
    menuGroup.add(playText);
    
    var instructions = game.add.text(game.world.centerX, 490, 
        '• Habla cuando se te indique un género\n' +
        '• Análisis avanzado de voz por frecuencia\n' +
        '• Acierta = Memes | Fallas = Screamers\n' +
        '• Hecho por John Vergara Seminario\n' +
        '• ¡Usa un micrófono de calidad!', {
        font: '16px Arial',
        fill: '#888888',
        align: 'center'
    });
    instructions.anchor.set(0.5);
    menuGroup.add(instructions);
}

// INICIAR JUEGO
function startGame() {
    currentScreen = 'game';
    menuGroup.visible = false;
    gameGroup.visible = true;
    resultGroup.visible = false;
    
    stopCurrentAudio();
    
    playerScore = 0;
    gameGroup.removeAll(true);
    
    createGameUI();
    startNewChallenge();
}

// CREAR INTERFAZ DE JUEGO
function createGameUI() {
    scoreText = game.add.text(20, 20, 'Puntos: ' + playerScore, {
        font: 'bold 20px Arial',
        fill: '#ffffff'
    });
    gameGroup.add(scoreText);
    
    timerText = game.add.text(500, 20, '', {
        font: 'bold 20px Arial',
        fill: '#ffffff'
    });
    gameGroup.add(timerText);
    
    challengeText = game.add.text(game.world.centerX, 150, '', {
        font: 'bold 28px Arial',
        fill: '#ffffff',
        align: 'center'
    });
    challengeText.anchor.set(0.5);
    gameGroup.add(challengeText);
    
    createRecordButton();
}

// CREAR BOTÓN DE GRABAR
function createRecordButton() {
    recordButton = game.add.graphics();
    recordButton.beginFill(CONFIG.COLORS.male.primary);
    recordButton.drawCircle(game.world.centerX, 400, 80);
    recordButton.endFill();
    recordButton.inputEnabled = true;
    recordButton.events.onInputDown.add(startRecording);
    gameGroup.add(recordButton);
    
    var micIcon = game.add.text(game.world.centerX, 400, '🎤', {
        font: 'bold 40px Arial',
        fill: '#ffffff',
        align: 'center'
    });
    micIcon.anchor.set(0.5);
    gameGroup.add(micIcon);
    
    var recordText = game.add.text(game.world.centerX, 470, 'MANTÉN PRESIONADO PARA GRABAR', {
        font: '16px Arial',
        fill: '#cccccc',
        align: 'center'
    });
    recordText.anchor.set(0.5);
    gameGroup.add(recordText);
}

// INICIAR NUEVO DESAFÍO
function startNewChallenge() {
    if (resultTimer) {
        resultTimer.destroy();
        resultTimer = null;
    }
    
    currentChallenge = Math.random() > 0.5 ? 'male' : 'female';
    
    challengeText.text = CONFIG.COLORS[currentChallenge].instruction;
    challengeText.fill = CONFIG.COLORS[currentChallenge].text;
    
    recordButton.clear();
    recordButton.beginFill(CONFIG.COLORS[currentChallenge].primary);
    recordButton.drawCircle(game.world.centerX, 400, 80);
    recordButton.endFill();
    
    timerText.text = '';
    isRecording = false;
    audioChunks = []; // Limpiar chunks anteriores
}

// INICIAR GRABACIÓN
function startRecording() {
    if (isRecording) return;
    
    isRecording = true;
    recordingTime = 0;
    audioChunks = [];
    
    // Configurar MediaRecorder
    navigator.mediaDevices.getUserMedia({ audio: true })
        .then(function(stream) {
            mediaRecorder = new MediaRecorder(stream);
            
            mediaRecorder.ondataavailable = function(event) {
                audioChunks.push(event.data);
            };
            
            mediaRecorder.onstop = function() {
                var audioBlob = new Blob(audioChunks, { type: 'audio/wav' });
                
                // USAR TU ANÁLISIS MEJORADO
                analyzeVoiceGender(audioBlob, function(detectedGender) {
                    showResult(detectedGender);
                });
                
                // Detener stream
                stream.getTracks().forEach(track => track.stop());
            };
            
            mediaRecorder.start();
            startRecordingTimer();
            
            // Cambiar interfaz
            recordButton.clear();
            recordButton.beginFill(CONFIG.COLORS.error);
            recordButton.drawCircle(game.world.centerX, 400, 100);
            recordButton.endFill();
            
            challengeText.text = '🎤 GRABANDO... HABLA AHORA';
            //timerText.text = 'Analizando...';
            
        })
        .catch(function(err) {
            console.error('Error accediendo al micrófono:', err);
            challengeText.text = '❌ Error de micrófono';
            isRecording = false;
        });
}

// TEMPORIZADOR DE GRABACIÓN
function startRecordingTimer() {
    recordingTime = 0;
    
    if (countdownTimer) {
        countdownTimer.destroy();
    }
    
    countdownTimer = game.time.create(false);
    countdownTimer.loop(100, function() {
        recordingTime += 100;
        
        if (recordingTime >= CONFIG.AUDIO.recordTime) {
            stopRecording();
        }
    });
    countdownTimer.start();
}

// DETENER GRABACIÓN
function stopRecording() {
    if (!isRecording) return;
    
    isRecording = false;
    
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
    }
    
    if (countdownTimer) {
        countdownTimer.destroy();
    }
    
    challengeText.text = '🔍 ANALIZANDO VOZ...';
}

// MOSTRAR RESULTADO
function showResult(detectedGender) {
    var isSuccess = detectedGender === currentChallenge;
    
    if (isSuccess) {
        playerScore++;
        showSuccessResult(detectedGender);
    } else {
        showErrorResult(detectedGender);
    }
    
    updateScore();
}

// MOSTRAR RESULTADO EXITOSO
function showSuccessResult(gender) {
    gameGroup.visible = false;
    resultGroup.visible = true;
    resultGroup.removeAll(true);
    
    stopCurrentAudio();
    
    var randomMeme = Math.floor(Math.random() * 3) + 1;
    
    var meme = game.add.sprite(game.world.centerX, 250, 'meme_' + randomMeme);
    meme.anchor.set(0.5);
    meme.scale.setTo(0.8, 0.8);
    resultGroup.add(meme);
    
    currentAudio = game.add.audio('meme_audio_' + randomMeme);
    currentAudio.play();
    
    var successText = game.add.text(game.world.centerX, 500, 
        '✅ ¡CORRECTO!\n' +
        'Género detectado: ' + (gender === 'male' ? 'MASCULINO' : 'FEMENINO') + '\n' +
        '+1 Punto - Total: ' + playerScore, {
        font: 'bold 20px Arial',
        fill: '#008000',
        align: 'center'
    });
    successText.anchor.set(0.5);
    resultGroup.add(successText);
    
    resultTimer = game.time.create(false);
    resultTimer.add(CONFIG.AUDIO.resultDisplayTime.success, function() {
        stopCurrentAudio();
        nextChallenge();
    });
    resultTimer.start();
}

// MOSTRAR RESULTADO ERRÓNEO
function showErrorResult(gender) {
    gameGroup.visible = false;
    resultGroup.visible = true;
    resultGroup.removeAll(true);
    
    stopCurrentAudio();
    
    var randomScreamer = Math.floor(Math.random() * 4) + 1;
    
    var screamer = game.add.sprite(game.world.centerX, game.world.centerY, 'screamer_' + randomScreamer);
    screamer.anchor.set(0.5);
    screamer.scale.setTo(1.2, 1.2);
    resultGroup.add(screamer);
    
    currentAudio = game.add.audio('screamer_audio_' + randomScreamer);
    currentAudio.play();
    
    var errorText = game.add.text(game.world.centerX, 550, 
        '❌ ¡ERROR!\n' +
        'Detectado: ' + (gender === 'male' ? 'MASCULINO' : 'FEMENINO') + '\n' +
        'Se pedía: ' + (currentChallenge === 'male' ? 'MASCULINO' : 'FEMENINO'), {
        font: 'bold 18px Arial',
        fill: '#ff4444',
        align: 'center'
    });
    errorText.anchor.set(0.5);
    resultGroup.add(errorText);
    
    resultTimer = game.time.create(false);
    resultTimer.add(CONFIG.AUDIO.resultDisplayTime.error, function() {
        stopCurrentAudio();
        nextChallenge();
    });
    resultTimer.start();
}

// SIGUIENTE DESAFÍO
function nextChallenge() {
    stopCurrentAudio();
    
    if (resultTimer) {
        resultTimer.destroy();
        resultTimer = null;
    }
    
    resultGroup.visible = false;
    gameGroup.visible = true;
    
    if (playerScore > highScore) {
        highScore = playerScore;
        saveHighScore();
    }
    
    startNewChallenge();
}

// ACTUALIZAR PUNTUACIÓN
function updateScore() {
    scoreText.text = 'Puntos: ' + playerScore;
}

// GUARDAR RÉCORD
function saveHighScore() {
    if (typeof(Storage) !== "undefined") {
        localStorage.setItem('voiceMirrorHighScore', highScore);
    }
}

// CARGAR RÉCORD
function loadHighScore() {
    if (typeof(Storage) !== "undefined") {
        var saved = localStorage.getItem('voiceMirrorHighScore');
        highScore = saved ? parseInt(saved) : 0;
    }
}

// UPDATE
function update() {
    // Para animaciones futuras
}

window.addEventListener('beforeunload', function() {
    if (isRecording) {
        stopRecording();
    }
    stopCurrentAudio();
});