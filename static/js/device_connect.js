document.addEventListener('DOMContentLoaded', () => {
    const i18n = {
        'zh-CN': {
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
            storage_detail: (used, total, avail) => `Used ${used} GB / ${total} GB (${avail} GB free)`,
        }
    };

    let currentLang = localStorage.getItem('afm_lang') || ((navigator.language || '').startsWith('zh') ? 'zh-CN' : 'en');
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
    const langToggle = document.getElementById('langToggle');
    const langLabel = document.getElementById('langLabel');
    const themeToggle = document.getElementById('themeToggle');
    const themeIcon = document.getElementById('themeIcon');

    let selectedSerial = '';
    let connectedDevices = [];
    let lastDeviceInfo = null;

    function applyTheme() {
        document.documentElement.setAttribute('data-theme', currentTheme);
        themeIcon.className = currentTheme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
        localStorage.setItem('afm_theme', currentTheme);
    }

    function applyLanguage() {
        document.documentElement.lang = currentLang;
        langLabel.textContent = currentLang === 'zh-CN' ? 'EN' : '中文';
        document.querySelectorAll('[data-lang]').forEach((el) => {
            const key = el.getAttribute('data-lang');
            if (key && typeof i18n[currentLang][key] === 'string') {
                el.textContent = i18n[currentLang][key];
            }
        });
        if (lastDeviceInfo) {
            renderDeviceInfo(lastDeviceInfo);
        } else {
            connectBtnText.textContent = t('btn_waiting');
        }
        localStorage.setItem('afm_lang', currentLang);
    }

    function setDisconnectedState(hasUnauthorized = false) {
        selectedSerial = '';
        lastDeviceInfo = null;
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
                connectedDevices = readyList;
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

    langToggle.addEventListener('click', () => {
        currentLang = currentLang === 'zh-CN' ? 'en' : 'zh-CN';
        applyLanguage();
    });

    themeToggle.addEventListener('click', () => {
        currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
        applyTheme();
    });

    applyTheme();
    applyLanguage();
    checkDevices();
    setInterval(() => checkDevices(false), 3000);
});
