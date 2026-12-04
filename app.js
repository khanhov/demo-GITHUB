// Cấu hình & Trạng thái ứng dụng
const state = {
  stream: null,
  autoScanTimer: null,
  isScanning: false,
  isSpeaking: false,
  lastSourceText: '',
  lastTranslatedText: '',
  isListening: false,
  recognition: null,
  tesseractWorker: null,
  settings: {
    apiKey: localStorage.getItem('gemini_api_key') || '',
    speechRate: parseFloat(localStorage.getItem('speech_rate') || '1.1'),
    intervalSec: parseInt(localStorage.getItem('scan_interval') || '3', 10),
  },
};

// DOM Elements
const el = {
  tabBtns: document.querySelectorAll('.tab-btn'),
  screenSection: document.getElementById('screenSection'),
  voiceSection: document.getElementById('voiceSection'),
  previewVideo: document.getElementById('previewVideo'),
  captureCanvas: document.getElementById('captureCanvas'),
  videoPlaceholder: document.getElementById('videoPlaceholder'),
  scanIndicator: document.getElementById('scanIndicator'),
  btnShareScreen: document.getElementById('btnShareScreen'),
  btnCamera: document.getElementById('btnCamera'),
  btnStopScreen: document.getElementById('btnStopScreen'),
  btnSnapTranslate: document.getElementById('btnSnapTranslate'),
  chkAutoScan: document.getElementById('chkAutoScan'),
  selectComicMode: document.getElementById('selectComicMode'),
  btnToggleVoice: document.getElementById('btnToggleVoice'),
  micCircle: document.getElementById('micCircle'),
  voiceStatus: document.getElementById('voiceStatus'),
  sourceText: document.getElementById('sourceText'),
  translatedText: document.getElementById('translatedText'),
  chkAutoSpeak: document.getElementById('chkAutoSpeak'),
  btnSpeakNow: document.getElementById('btnSpeakNow'),
  btnClear: document.getElementById('btnClear'),
  historyList: document.getElementById('historyList'),
  settingsModal: document.getElementById('settingsModal'),
  btnSettings: document.getElementById('btnSettings'),
  btnCloseSettings: document.getElementById('btnCloseSettings'),
  btnSaveSettings: document.getElementById('btnSaveSettings'),
  inputApiKey: document.getElementById('inputApiKey'),
  inputSpeechRate: document.getElementById('inputSpeechRate'),
  inputInterval: document.getElementById('inputInterval'),
};

// Khởi tạo
function init() {
  el.inputApiKey.value = state.settings.apiKey;
  el.inputSpeechRate.value = state.settings.speechRate;
  el.inputInterval.value = state.settings.intervalSec;

  // Chuyển tab
  el.tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      el.tabBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const mode = btn.dataset.mode;
      el.screenSection.classList.toggle('hidden', mode !== 'screen');
      el.voiceSection.classList.toggle('hidden', mode !== 'voice');
    });
  });

  // Sự kiện màn hình / camera
  el.btnShareScreen.addEventListener('click', startScreenShare);
  el.btnCamera.addEventListener('click', startCamera);
  el.btnStopScreen.addEventListener('click', stopMedia);
  el.btnSnapTranslate.addEventListener('click', captureAndTranslate);
  el.chkAutoScan.addEventListener('change', toggleAutoScan);

  // Sự kiện giọng nói
  el.btnToggleVoice.addEventListener('click', toggleVoiceRecognition);
  el.btnSpeakNow.addEventListener('click', () => speakVietnamese(state.lastTranslatedText));
  el.btnClear.addEventListener('click', clearHistory);

  // Cài đặt
  el.btnSettings.addEventListener('click', () => el.settingsModal.classList.remove('hidden'));
  el.btnCloseSettings.addEventListener('click', () => el.settingsModal.classList.add('hidden'));
  el.btnSaveSettings.addEventListener('click', saveSettings);
}

function saveSettings() {
  state.settings.apiKey = el.inputApiKey.value.trim();
  state.settings.speechRate = parseFloat(el.inputSpeechRate.value) || 1.1;
  state.settings.intervalSec = Math.max(2, parseInt(el.inputInterval.value, 10) || 3);

  localStorage.setItem('gemini_api_key', state.settings.apiKey);
  localStorage.setItem('speech_rate', state.settings.speechRate);
  localStorage.setItem('scan_interval', state.settings.intervalSec);

  el.settingsModal.classList.add('hidden');
  if (state.stream && el.chkAutoScan.checked) {
    startAutoScan();
  }
}

// 1. Chia sẻ màn hình điện thoại / thiết bị
async function startScreenShare() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    alert('Trình duyệt này không hỗ trợ chia sẻ màn hình trực tiếp. Hãy thử Chrome trên Android hoặc dùng nút Camera.');
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { facingMode: 'environment' },
      audio: false,
    });
    attachStream(stream);
  } catch (err) {
    console.error('Lỗi chia sẻ màn hình:', err);
  }
}

// Dự phòng dùng Camera sau
async function startCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    attachStream(stream);
  } catch (err) {
    alert('Không thể mở Camera: ' + err.message);
  }
}

function attachStream(stream) {
  stopMedia();
  state.stream = stream;
  el.previewVideo.srcObject = stream;
  el.videoPlaceholder.classList.add('hidden');
  el.btnShareScreen.classList.add('hidden');
  el.btnCamera.classList.add('hidden');
  el.btnStopScreen.classList.remove('hidden');
  el.btnSnapTranslate.disabled = false;

  stream.getVideoTracks()[0].addEventListener('ended', stopMedia);

  if (el.chkAutoScan.checked) {
    startAutoScan();
  }
}

function stopMedia() {
  if (state.autoScanTimer) {
    clearInterval(state.autoScanTimer);
    state.autoScanTimer = null;
  }
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }
  el.previewVideo.srcObject = null;
  el.videoPlaceholder.classList.remove('hidden');
  el.scanIndicator.classList.add('hidden');
  el.btnShareScreen.classList.remove('hidden');
  el.btnCamera.classList.remove('hidden');
  el.btnStopScreen.classList.add('hidden');
  el.btnSnapTranslate.disabled = true;
}

function toggleAutoScan() {
  if (el.chkAutoScan.checked && state.stream) {
    startAutoScan();
  } else if (state.autoScanTimer) {
    clearInterval(state.autoScanTimer);
    state.autoScanTimer = null;
  }
}

function startAutoScan() {
  if (state.autoScanTimer) clearInterval(state.autoScanTimer);
  state.autoScanTimer = setInterval(() => {
    if (state.stream && !state.isScanning && !state.isSpeaking) {
      captureAndTranslate();
    }
  }, state.settings.intervalSec * 1000);
}

// 2. Chụp khung hình & Dịch EN -> VI
async function captureAndTranslate() {
  if (!state.stream || state.isScanning) return;
  const video = el.previewVideo;
  if (video.videoWidth === 0 || video.videoHeight === 0) return;

  state.isScanning = true;
  el.scanIndicator.classList.remove('hidden');

  try {
    const canvas = el.captureCanvas;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    if (state.settings.apiKey) {
      const base64Image = canvas.toDataURL('image/jpeg', 0.75).split(',')[1];
      const result = await translateImageWithGemini(base64Image);
      if (result && result.vi) {
        updateResult(result.en || '(Nội dung trên màn hình)', result.vi);
      }
    } else {
      const enText = await runTesseractOCR(canvas);
      const cleaned = enText.replace(/\s+/g, ' ').trim();
      if (cleaned.length >= 3 && cleaned !== state.lastSourceText) {
        const viText = await translateTextFree(cleaned);
        updateResult(cleaned, viText);
      }
    }
  } catch (err) {
    console.error('Lỗi quét & dịch:', err);
    el.sourceText.textContent = 'Lỗi kết nối / API';
    el.translatedText.textContent = '⚠️ ' + (err.message || 'Không thể dịch khung hình này.');
  } finally {
    state.isScanning = false;
    el.scanIndicator.classList.add('hidden');
  }
}

async function runTesseractOCR(canvas) {
  if (!state.tesseractWorker) {
    state.tesseractWorker = await Tesseract.createWorker('eng');
  }
  const { data } = await state.tesseractWorker.recognize(canvas);
  return data.text || '';
}

async function translateImageWithGemini(base64Image) {
  const mode = el.selectComicMode ? el.selectComicMode.value : 'dialogue';
  const promptText =
    mode === 'first_person'
      ? `Bạn là AI kể chuyện từ ảnh truyện tranh (manga/webtoon/manhwa).
Quy tắc BẮT BUỘC:
1. CHỈ đọc chữ nằm BÊN TRONG bóng thoại (speech bubbles) và bóng suy nghĩ (thought bubbles). TUYỆT ĐỐI BỎ QUA mọi chữ nằm bên ngoài bóng thoại (hiệu ứng âm thanh SFX, chữ nền, giao diện, thanh địa chỉ, logo, watermark).
2. Tóm tắt và kể lại nội dung các lời thoại đó bằng Tiếng Việt theo NGÔI THỨ NHẤT ("tôi") thật tự nhiên, mượt mà, dễ nghe như đang kể chuyện. Không dùng ký tự đặc biệt hay ngoặc đơn.
3. Trả về JSON dạng {"en": "lời thoại gốc", "vi": "đoạn kể tiếng Việt"}. Nếu không có bóng thoại nào, trả về {"en": "", "vi": ""}.`
      : `Bạn là biên dịch viên truyện tranh (manga/webtoon/manhwa) chuyên nghiệp từ Tiếng Anh sang Tiếng Việt.
Quy tắc BẮT BUỘC:
1. CHỈ đọc chữ nằm BÊN TRONG bóng thoại (speech bubbles) và bóng suy nghĩ (thought bubbles) theo thứ tự từ trên xuống dưới.
2. TUYỆT ĐỐI BỎ QUA mọi chữ nằm bên ngoài bóng thoại: hiệu ứng âm thanh (SFX như THUMP, STEP, BAM...), chữ nền, tiêu đề web, thanh trạng thái, logo, watermark.
3. Dịch sang Tiếng Việt thật tự nhiên, chuẩn ngữ cảnh, dễ nghe khi đọc thành tiếng. Không thêm tên nhân vật, không thêm ngoặc đơn/ký tự lạ. Mỗi câu thoại kết thúc bằng dấu chấm và xuống dòng để ngắt nghỉ rõ ràng.
4. Trả về JSON dạng {"en": "lời thoại gốc", "vi": "bản dịch tiếng Việt"}. Nếu không có bóng thoại nào, trả về {"en": "", "vi": ""}.`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${state.settings.apiKey}`;
  const body = {
    contents: [
      {
        parts: [
          { text: promptText },
          {
            inline_data: { mime_type: 'image/jpeg', data: base64Image },
          },
        ],
      },
    ],
    generationConfig: { responseMimeType: 'application/json' },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `Lỗi Gemini API (${res.status})`);
  }
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) return null;
  const cleanedJson = raw.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
  return JSON.parse(cleanedJson);
}

async function translateTextFree(text) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=${encodeURIComponent(text.slice(0, 1000))}`;
  const res = await fetch(url);
  const data = await res.json();
  if (Array.isArray(data?.[0])) {
    return data[0].map((item) => item[0]).join('');
  }
  return text;
}

async function translateText(text) {
  if (state.settings.apiKey) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${state.settings.apiKey}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Bạn là biên dịch viên truyện tranh chuyên nghiệp. Hãy dịch lời thoại tiếng Anh sau sang tiếng Việt thật tự nhiên, đúng sắc thái nhân vật, chỉ trả về bản dịch:\n${text}` }] }],
      }),
    });
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || translateTextFree(text);
  }
  return translateTextFree(text);
}

// 3. Giọng nói dịch trực tiếp (EN -> VI)
function toggleVoiceRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    alert('Trình duyệt không hỗ trợ nhận diện giọng nói. Hãy dùng Google Chrome.');
    return;
  }

  if (state.isListening) {
    state.isListening = false;
    if (state.recognition) state.recognition.stop();
    el.micCircle.classList.remove('listening');
    el.voiceStatus.textContent = 'Đã dừng nghe.';
    el.btnToggleVoice.textContent = '🎙️ Bắt đầu nghe & dịch giọng nói';
    return;
  }

  const recognition = new SpeechRecognition();
  recognition.lang = 'en-US';
  recognition.continuous = true;
  recognition.interimResults = false;

  recognition.onstart = () => {
    state.isListening = true;
    el.micCircle.classList.add('listening');
    el.voiceStatus.textContent = 'Đang nghe Tiếng Anh... Hãy nói!';
    el.btnToggleVoice.textContent = '⏹️ Dừng nghe';
  };

  recognition.onresult = async (event) => {
    const lastIdx = event.results.length - 1;
    const enSpeech = event.results[lastIdx][0].transcript.trim();
    if (!enSpeech) return;
    el.voiceStatus.textContent = `Đã nghe: "${enSpeech}"`;
    const viText = await translateText(enSpeech);
    updateResult(enSpeech, viText);
  };

  recognition.onerror = (e) => {
    console.error('Lỗi mic:', e.error);
    el.voiceStatus.textContent = 'Lỗi micro: ' + e.error;
  };

  recognition.onend = () => {
    if (state.isListening) {
      recognition.start(); // Tự động nghe tiếp
    }
  };

  state.recognition = recognition;
  recognition.start();
}

// 4. Hiển thị kết quả & Đọc Tiếng Việt
function updateResult(enText, viText) {
  if (!viText || viText === state.lastTranslatedText) return;
  state.lastSourceText = enText;
  state.lastTranslatedText = viText;

  el.sourceText.textContent = enText;
  el.sourceText.classList.remove('muted');
  el.translatedText.textContent = viText;

  const item = document.createElement('div');
  item.className = 'history-item';
  item.innerHTML = `<div class="h-en">${escapeHtml(enText)}</div><div class="h-vi">${escapeHtml(viText)}</div>`;
  el.historyList.prepend(item);

  if (el.chkAutoSpeak.checked) {
    speakVietnamese(viText);
  }
}

function speakVietnamese(text) {
  if (!text || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = 'vi-VN';
  utter.rate = state.settings.speechRate;

  // Chọn giọng Tiếng Việt tự nhiên nhất có sẵn trên thiết bị
  const voices = window.speechSynthesis.getVoices();
  const viVoice =
    voices.find((v) => v.lang.startsWith('vi') && /google|natural|hoaimy|namminh/i.test(v.name)) ||
    voices.find((v) => v.lang.startsWith('vi'));
  if (viVoice) utter.voice = viVoice;

  state.isSpeaking = true;
  utter.onend = () => { state.isSpeaking = false; };
  utter.onerror = () => { state.isSpeaking = false; };
  window.speechSynthesis.speak(utter);
}

function clearHistory() {
  state.lastSourceText = '';
  state.lastTranslatedText = '';
  el.sourceText.textContent = 'Chưa có nội dung...';
  el.sourceText.classList.add('muted');
  el.translatedText.textContent = 'Bản dịch sẽ hiển thị ở đây...';
  el.historyList.innerHTML = '';
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

init();
