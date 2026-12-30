document.addEventListener('DOMContentLoaded', () => {
    const i18n = {
        'zh-CN': {
            page_title: 'Android 文件管理器 · 连接设备',
            app_name: 'Android 文件管理器',
            app_subtitle: 'ADB 高速设备管理工作台',
            refresh: '刷新',
            waiting_usb: '等待 USB 设备接入',
            scanning_devices: '正在扫描 ADB 设备...',
            connected_status: '设备已连接',
            unauthorized_status: '请在手机上允许 USB 调试授权',
            waiting_connect: '等待设备连接',
            select_device: '已检测到多台设备，请选择：',
            guide_title: '快速连接指引',
            guide_step_1: '使用数据线将 Android 手机连接至电脑',
            guide_step_2: '在手机「设置 → 开发者选项」中开启 USB 调试',
            guide_step_3: '在手机弹窗中点击「允许 USB 调试」授权此电脑',
            storage: '存储空间',
            battery: '电池电量',
            btn_waiting: '等待设备连接...',
            btn_enter: '进入文件管理',
            charging: '正在充电',
            discharging: '使用电池供电',
            storage_detail: (used, total, avail) => `已用 ${used}/${total} GB · 可用 ${avail} GB`,
        },
        'en': {
            page_title: 'Android File Manager · Connect Device',
            app_name: 'Android File Manager',
            app_subtitle: 'ADB High-Speed Device Workbench',
            refresh: 'Refresh',
            waiting_usb: 'Waiting for USB device',
            scanning_devices: 'Scanning ADB devices...',
            connected_status: 'Device Connected',
            unauthorized_status: 'Please allow USB debugging on device',
            waiting_connect: 'Waiting for Device',
            select_device: 'Multiple devices detected:',
            guide_title: 'Quick Connection Guide',
            guide_step_1: 'Connect your Android phone to this computer via USB',
            guide_step_2: 'Enable USB Debugging in Settings → Developer Options',
            guide_step_3: 'Tap "Allow USB Debugging" on your phone screen',
            storage: 'Storage',
            battery: 'Battery',
            btn_waiting: 'Waiting for device...',
            btn_enter: 'Open File Manager',
            charging: 'Charging',
            discharging: 'On battery',
            storage_detail: (used, total, avail) => `Used ${used}/${total} GB · ${avail} GB free`,
        },
        'ja': {
            page_title: 'Android ファイルマネージャー · デバイス接続',
            app_name: 'Android ファイルマネージャー',
            app_subtitle: 'ADB 高速デバイス管理ワークベンチ',
            refresh: '更新',
            waiting_usb: 'USB デバイスの接続を待機中',
            scanning_devices: 'ADB デバイスをスキャン中...',
            connected_status: 'デバイス接続済み',
            unauthorized_status: 'スマホ画面で USB デバッグを許可してください',
            waiting_connect: 'デバイス接続待機中',
            select_device: '複数のデバイスが検出されました：',
            guide_title: 'クイック接続ガイド',
            guide_step_1: 'USB ケーブルで Android スマホを PC に接続します',
            guide_step_2: '「設定 → 開発者向けオプション」で USB デバッグを有効にします',
            guide_step_3: 'スマホのポップアップで「USB デバッグを許可」をタップします',
            storage: 'ストレージ',
            battery: 'バッテリー',
            btn_waiting: 'デバイスを待機中...',
            btn_enter: 'ファイル管理を開く',
            charging: '充電中',
            discharging: 'バッテリー駆動中',
            storage_detail: (used, total, avail) => `使用済み ${used}/${total} GB · 空き ${avail} GB`,
        },
        'ko': {
            page_title: 'Android 파일 관리자 · 기기 연결',
            app_name: 'Android 파일 관리자',
            app_subtitle: 'ADB 고속 기기 관리 워크벤치',
            refresh: '새로고침',
            waiting_usb: 'USB 기기 연결 대기 중',
            scanning_devices: 'ADB 기기 검색 중...',
            connected_status: '기기 연결됨',
            unauthorized_status: '휴대폰에서 USB 디버깅을 허용해 주세요',
            waiting_connect: '기기 연결 대기 중',
            select_device: '여러 기기가 감지되었습니다:',
            guide_title: '빠른 연결 가이드',
            guide_step_1: 'USB 케이블로 Android 휴대폰을 컴퓨터에 연결하세요',
            guide_step_2: '설정 → 개발자 옵션에서 USB 디버깅을 켜세요',
            guide_step_3: '휴대폰 팝업에서 "USB 디버깅 허용"을 누르세요',
            storage: '저장 공간',
            battery: '배터리',
            btn_waiting: '기기 연결 대기 중...',
            btn_enter: '파일 관리자 열기',
            charging: '충전 중',
            discharging: '배터리 사용 중',
            storage_detail: (used, total, avail) => `사용 ${used}/${total} GB · 여유 ${avail} GB`,
        },
        'fr': {
            page_title: 'Gestionnaire de fichiers Android · Connexion',
            app_name: 'Gestionnaire Android',
            app_subtitle: 'Gestionnaire ADB haute vitesse',
            refresh: 'Actualiser',
            waiting_usb: 'En attente d’un appareil USB',
            scanning_devices: 'Recherche des appareils ADB...',
            connected_status: 'Appareil connecté',
            unauthorized_status: 'Autorisez le débogage USB sur votre téléphone',
            waiting_connect: 'En attente de connexion',
            select_device: 'Plusieurs appareils détectés :',
            guide_title: 'Guide de connexion rapide',
            guide_step_1: 'Branchez votre téléphone Android à cet ordinateur en USB',
            guide_step_2: 'Activez le débogage USB dans Paramètres → Options développeur',
            guide_step_3: 'Appuyez sur « Autoriser le débogage USB » sur votre écran',
            storage: 'Stockage',
            battery: 'Batterie',
            btn_waiting: 'En attente de l’appareil...',
            btn_enter: 'Ouvrir le gestionnaire',
            charging: 'En charge',
            discharging: 'Sur batterie',
            storage_detail: (used, total, avail) => `Utilisé ${used}/${total} Go · ${avail} Go libres`,
        },
        'de': {
            page_title: 'Android-Dateimanager · Gerät verbinden',
            app_name: 'Android-Dateimanager',
            app_subtitle: 'Schnelle ADB-Geräteverwaltung',
            refresh: 'Aktualisieren',
            waiting_usb: 'Warten auf USB-Gerät',
            scanning_devices: 'ADB-Geräte werden gesucht...',
            connected_status: 'Gerät verbunden',
            unauthorized_status: 'Bitte USB-Debugging auf dem Handy zulassen',
            waiting_connect: 'Warten auf Gerät',
            select_device: 'Mehrere Geräte erkannt:',
            guide_title: 'Kurzanleitung zur Verbindung',
            guide_step_1: 'Verbinden Sie Ihr Android-Smartphone per USB mit dem PC',
            guide_step_2: 'Aktivieren Sie USB-Debugging unter Einstellungen → Entwickleroptionen',
            guide_step_3: 'Tippen Sie auf dem Handy auf „USB-Debugging zulassen“',
            storage: 'Speicher',
            battery: 'Akku',
            btn_waiting: 'Warten auf Gerät...',
            btn_enter: 'Dateimanager öffnen',
            charging: 'Wird geladen',
            discharging: 'Akkubetrieb',
            storage_detail: (used, total, avail) => `Belegt ${used}/${total} GB · ${avail} GB frei`,
        },
        'es': {
            page_title: 'Gestor de archivos Android · Conectar',
            app_name: 'Gestor de archivos Android',
            app_subtitle: 'Estación ADB de alta velocidad',
            refresh: 'Actualizar',
            waiting_usb: 'Esperando dispositivo USB',
            scanning_devices: 'Buscando dispositivos ADB...',
            connected_status: 'Dispositivo conectado',
            unauthorized_status: 'Permita la depuración USB en el teléfono',
            waiting_connect: 'Esperando conexión',
            select_device: 'Múltiples dispositivos detectados:',
            guide_title: 'Guía rápida de conexión',
            guide_step_1: 'Conecte su teléfono Android a la computadora por USB',
            guide_step_2: 'Active la depuración USB en Ajustes → Opciones de desarrollador',
            guide_step_3: 'Toque «Permitir depuración USB» en la pantalla del teléfono',
            storage: 'Almacenamiento',
            battery: 'Batería',
            btn_waiting: 'Esperando dispositivo...',
            btn_enter: 'Abrir gestor de archivos',
            charging: 'Cargando',
            discharging: 'Con batería',
            storage_detail: (used, total, avail) => `Usado ${used}/${total} GB · ${avail} GB libres`,
        }
    };

    const SUPPORTED_LANGS = Object.keys(i18n);

    function detectInitialLang() {
        const saved = localStorage.getItem('afm_lang');
        if (saved && SUPPORTED_LANGS.includes(saved)) return saved;
        const nav = (navigator.language || 'en').toLowerCase();
        if (nav.startsWith('zh')) return 'zh-CN';
        const prefix = nav.split('-')[0];
        return SUPPORTED_LANGS.includes(prefix) ? prefix : 'en';
    }

    let currentLang = detectInitialLang();
    let currentTheme = localStorage.getItem('afm_theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

    const t = (key) => (i18n[currentLang] && i18n[currentLang][key]) || key;

    // DOM
    const statusBadge = document.getElementById('statusBadge');
    const statusText = document.getElementById('statusText');
    const deviceName = document.getElementById('deviceName');
    const deviceSerial = document.getElementById('deviceSerial');
    const androidChip = document.getElementById('androidChip');
    const androidVersion = document.getElementById('androidVersion');
    const deviceSelector = document.getElementById('deviceSelector');
    const devicePills = document.getElementById('devicePills');
    const guideBox = document.getElementById('guideBox');
    const metricsGrid = document.getElementById('metricsGrid');
    const storagePercent = document.getElementById('storagePercent');
    const storageFill = document.getElementById('storageFill');
    const storageInfo = document.getElementById('storageInfo');
    const batteryPercent = document.getElementById('batteryPercent');
    const batteryFill = document.getElementById('batteryFill');
    const batteryStatus = document.getElementById('batteryStatus');
    const batteryIcon = document.getElementById('batteryIcon');
    const phoneImage = document.getElementById('phoneImage');
    const phonePlaceholder = document.getElementById('phonePlaceholder');
    const refreshScreenBtn = document.getElementById('refreshScreenBtn');
    const connectBtn = document.getElementById('connectBtn');
    const connectBtnText = document.getElementById('connectBtnText');
    const refreshBtn = document.getElementById('refreshBtn');
    const langSelect = document.getElementById('langSelect');
    const themeToggle = document.getElementById('themeToggle');
    const themeIcon = document.getElementById('themeIcon');

    let selectedSerial = '';
    let lastDeviceInfo = null;
    let lastUnauthorized = false;

    function applyTheme() {
        document.documentElement.setAttribute('data-theme', currentTheme);
        themeIcon.className = currentTheme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
        localStorage.setItem('afm_theme', currentTheme);
    }

    function applyLanguage() {
        document.documentElement.lang = currentLang;
        document.title = t('page_title');
        if (langSelect) langSelect.value = currentLang;
        document.querySelectorAll('[data-lang]').forEach((el) => {
            const key = el.getAttribute('data-lang');
            if (key && typeof i18n[currentLang][key] === 'string') {
                el.textContent = i18n[currentLang][key];
            }
        });
        if (lastDeviceInfo) {
            renderDeviceInfo(lastDeviceInfo);
        } else {
            statusText.textContent = lastUnauthorized ? t('unauthorized_status') : t('scanning_devices');
            deviceName.textContent = t('waiting_connect');
            connectBtnText.textContent = t('btn_waiting');
        }
        localStorage.setItem('afm_lang', currentLang);
    }

    function setDisconnectedState(hasUnauthorized = false) {
        selectedSerial = '';
        lastDeviceInfo = null;
        lastUnauthorized = hasUnauthorized;
        statusBadge.className = 'status-badge scanning';
        statusText.textContent = hasUnauthorized ? t('unauthorized_status') : t('scanning_devices');
        deviceName.textContent = t('waiting_connect');
        deviceSerial.textContent = '--';
        androidChip.style.display = 'none';
        deviceSelector.style.display = 'none';
        guideBox.style.display = 'block';
        metricsGrid.style.display = 'none';
        phoneImage.classList.remove('visible');
        phonePlaceholder.style.display = 'flex';
        refreshScreenBtn.style.display = 'none';
        connectBtn.disabled = true;
        connectBtn.classList.remove('ready');
        connectBtnText.textContent = t('btn_waiting');
    }

    function renderDeviceInfo(data) {
        lastDeviceInfo = data;
        statusBadge.className = 'status-badge connected';
        statusText.textContent = t('connected_status');
        deviceName.textContent = data.phone_name || data.serial;
        deviceSerial.textContent = data.serial || selectedSerial;

        if (data.android_version) {
            androidVersion.textContent = `Android ${data.android_version}`;
            androidChip.style.display = 'inline-flex';
        } else {
            androidChip.style.display = 'none';
        }

        const total = Number(data.storage_total_size) || 0;
        const used = Number(data.storage_use_size) || 0;
        const avail = Number(data.storage_avail_size) || Math.max(0, +(total - used).toFixed(2));
        const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;

        storagePercent.textContent = `${pct}%`;
        storageFill.style.width = `${pct}%`;
        storageInfo.textContent = i18n[currentLang].storage_detail(used, total, avail);

        const level = Number(data.battery_use) || 0;
        const charging = Boolean(data.battery_charging);
        batteryPercent.textContent = `${level}%`;
        batteryFill.style.width = `${level}%`;
        batteryStatus.textContent = charging ? t('charging') : t('discharging');

        if (charging) {
            batteryIcon.className = 'fas fa-bolt';
            batteryFill.style.background = 'linear-gradient(90deg, #10b981, #34d399)';
        } else if (level <= 20) {
            batteryIcon.className = 'fas fa-battery-quarter';
            batteryFill.style.background = 'linear-gradient(90deg, #ef4444, #f87171)';
        } else if (level <= 50) {
            batteryIcon.className = 'fas fa-battery-half';
            batteryFill.style.background = 'linear-gradient(90deg, #f59e0b, #fbbf24)';
        } else {
            batteryIcon.className = 'fas fa-battery-three-quarters';
            batteryFill.style.background = 'linear-gradient(90deg, #10b981, #34d399)';
        }

        guideBox.style.display = 'none';
        metricsGrid.style.display = 'grid';

        connectBtn.disabled = false;
        connectBtn.classList.add('ready');
        connectBtnText.textContent = t('btn_enter');
    }

    function loadScreenshot(serial) {
        if (!serial) return;
        const imgUrl = `/screenshot/${encodeURIComponent(serial)}?t=${Date.now()}`;
        const tmp = new Image();
        tmp.onload = () => {
            phoneImage.src = imgUrl;
            phoneImage.classList.add('visible');
            phonePlaceholder.style.display = 'none';
            refreshScreenBtn.style.display = 'flex';
        };
        tmp.src = imgUrl;
    }

    async function fetchDeviceInfo(serial) {
        try {
            const resp = await fetch('/api/device_info', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: serial })
            });
            if (!resp.ok) throw new Error('Device info failed');
            const data = await resp.json();
            if (serial !== selectedSerial) return;
            renderDeviceInfo(data);
            loadScreenshot(serial);
        } catch (err) {
            console.error('获取设备信息失败:', err);
        }
    }

    function renderDeviceSelector(details) {
        const readyDevices = details.filter((d) => d.state === 'device');
        if (readyDevices.length <= 1) {
            deviceSelector.style.display = 'none';
            return;
        }
        deviceSelector.style.display = 'flex';
        devicePills.innerHTML = '';
        readyDevices.forEach((d) => {
            const btn = document.createElement('button');
            btn.className = `device-pill ${d.serial === selectedSerial ? 'active' : ''}`;
            btn.innerHTML = `<i class="fas fa-mobile-screen-button"></i><span>${d.model}</span>`;
            btn.addEventListener('click', () => {
                if (selectedSerial !== d.serial) {
                    selectedSerial = d.serial;
                    renderDeviceSelector(details);
                    fetchDeviceInfo(selectedSerial);
                }
            });
            devicePills.appendChild(btn);
        });
    }

    async function checkDevices(manual = false) {
        if (manual) refreshBtn.classList.add('spinning');
        try {
            const resp = await fetch('/api/get_device');
            const data = await resp.json();
            const details = data.device_details || [];
            const readyList = data.devices || [];

            if (data.connected && readyList.length > 0) {
                const prevSerial = selectedSerial;
                if (!selectedSerial || !readyList.includes(selectedSerial)) {
                    selectedSerial = readyList[0];
                }
                renderDeviceSelector(details);
                if (prevSerial !== selectedSerial || !lastDeviceInfo || manual) {
                    await fetchDeviceInfo(selectedSerial);
                }
            } else {
                const hasUnauth = details.some((d) => d.state === 'unauthorized');
                setDisconnectedState(hasUnauth);
            }
        } catch (err) {
            console.error('检查设备连接失败:', err);
        } finally {
            if (manual) setTimeout(() => refreshBtn.classList.remove('spinning'), 300);
        }
    }

    connectBtn.addEventListener('click', () => {
        if (selectedSerial) {
            window.location.href = `/index.html?id=${encodeURIComponent(selectedSerial)}`;
        }
    });

    refreshBtn.addEventListener('click', () => checkDevices(true));
    refreshScreenBtn.addEventListener('click', () => loadScreenshot(selectedSerial));

    if (langSelect) {
        langSelect.addEventListener('change', (e) => {
            currentLang = e.target.value;
            applyLanguage();
        });
    }

    themeToggle.addEventListener('click', () => {
        currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
        applyTheme();
    });

    applyTheme();
    applyLanguage();
    checkDevices();
    setInterval(() => checkDevices(false), 3000);
});
