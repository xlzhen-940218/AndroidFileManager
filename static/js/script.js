// script.js - Android File Manager Frontend
(() => {
    const params = new URLSearchParams(window.location.search);
    let serialId = params.get('id') || '';

    const TEXT_EXTS = new Set([
        '.txt', '.md', '.json', '.xml', '.log', '.csv', '.ini', '.conf', '.cfg',
        '.yaml', '.yml', '.html', '.htm', '.css', '.js', '.ts', '.py', '.java',
        '.kt', '.c', '.cpp', '.h', '.sh', '.bat', '.sql', '.properties', '.gradle'
    ]);

    const SUPPORTED_LANGS = ['zh-CN', 'en', 'ja', 'ko', 'fr', 'de', 'es'];

    function detectInitialLang() {
        const saved = localStorage.getItem('afm_lang');
        if (saved && SUPPORTED_LANGS.includes(saved)) return saved;
        const nav = (navigator.language || 'en').toLowerCase();
        if (nav.startsWith('zh')) return 'zh-CN';
        const prefix = nav.split('-')[0];
        return SUPPORTED_LANGS.includes(prefix) ? prefix : 'en';
    }

    const state = {
        lang: detectInitialLang(),
        theme: localStorage.getItem('afm_theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
        category: 'image',
        view: localStorage.getItem('afm_view') || 'grid',
        sortField: 'date',
        sortDesc: true,
        search: '',
        currentPage: 1,
        itemsPerPage: parseInt(localStorage.getItem('afm_page_size') || '36', 10) || 36,
        totalItems: 0,
        totalSize: 0,
        totalPages: 1,
        currentPath: '/sdcard/',
        files: [],
        filteredFiles: [],
        selectedPaths: new Set(),
        selectMode: false,
        previewFile: null,
        lightboxFiles: [],
        lightboxIndex: -1,
        lightboxZoom: 1,
        lightboxRotate: 0,
        uploadQueue: [],
        uploading: false,
        contextFile: null,
        loading: false,
        storageDir: '',
        accessScope: null,
        rootFolderLock: '',
        allowedFolders: []
    };

    const i18n = {
        'zh-CN': {
            title: 'Android 文件管理',
            switch_device: '切换设备',
            storage: '存储空间',
            categories: '媒体与分类',
            device_storage: '设备存储',
            images: '图片',
            videos: '视频',
            audios: '音频',
            documents: '文档',
            apk: '安装包',
            archives: '压缩包',
            file_manager: '文件管理',
            export_settings: '本地缓存目录',
            sort_date: '按时间',
            sort_name: '按名称',
            sort_size: '按大小',
            search_placeholder: '搜索当前列表... ( / )',
            new_folder: '新建文件夹',
            upload_files: '上传文件',
            select_all: '全选本页',
            select_all_pages: (n) => `全选全部 (${n})`,
            deselect_all: '取消全选',
            deleting_title: '正在批量删除...',
            stop_action: '停止',
            download: '下载',
            rename: '重命名',
            move_to: '移动到',
            copy_to: '复制到',
            col_name: '名称',
            device_disconnected: '设备连接已断开，请检查 USB 数据线或重新授权',
            reconnect: '重新连接',
            delete: '删除',
            cancel: '取消',
            confirm: '确定',
            home: '内部存储',
            type: '类型',
            size: '大小',
            date: '时间',
            resolution: '分辨率',
            duration: '时长',
            location: '路径',
            image: '图片',
            video: '视频',
            audio: '音频',
            document: '文档',
            zip: '压缩包',
            folder: '文件夹',
            file: '文件',
            ctx_open: '打开 / 预览',
            copy_path: '复制路径',
            drop_anywhere: '松开鼠标即可上传文件到设备',
            upload_target: '目标目录：',
            drag_and_drop: '点击选择或拖拽文件/文件夹到此处',
            upload_hint: '支持多文件与整个文件夹上传，按文件类型自动分类',
            upload_auto_classify: '按文件类型自动分类 → /sdcard/PC/<类型>/',
            select_files: '选择文件',
            select_folder: '选择文件夹',
            start_upload: '开始上传',
            empty_title: '暂无文件',
            empty_desc: '当前目录或分类下没有找到任何文件，你可以点击上方按钮上传文件。',
            empty_search: '未找到匹配的文件，请尝试其他关键词。',
            items_unit: (n) => `${n} 项`,
            selected_unit: (n) => `已选 ${n} 项`,
            page_info: (s, e, total) => `显示 ${s}–${e} / 共 ${total} 项`,
            storage_caption: (u, t, a) => `已用 ${u} GB / ${t} GB（可用 ${a} GB）`,
            copied: '已复制到剪贴板',
            delete_confirm_title: '确认删除',
            delete_confirm_msg: (name) => `确定要从设备永久删除 “${name}” 吗？此操作无法撤销。`,
            batch_delete_msg: (n) => `确定要从设备永久删除选中的 ${n} 个项目吗？此操作无法撤销。`,
            rename_title: '重命名',
            new_folder_title: '新建文件夹',
            export_dir_title: '设置本地缓存/导出目录',
            export_dir_desc: '预览与下载的文件会保存在此电脑目录中：',
            upload_success: (n) => `成功上传 ${n} 个文件到设备`,
            upload_fail: '上传失败',
            delete_success: '删除成功',
            rename_success: '重命名成功',
            mkdir_success: '文件夹创建成功',
            export_updated: '本地目录已更新',
            no_device: '未指定设备，正在返回连接页...',
            text_truncated: '文件较大，仅展示前 512KB 内容',
            open_new_tab: '在新标签页打开',
            copy_content: '复制内容',
            click_zoom: '点击放大查看'
        },
        'en': {
            title: 'Android File Manager',
            switch_device: 'Switch Device',
            storage: 'Storage',
            categories: 'Media & Categories',
            device_storage: 'Device Storage',
            images: 'Images',
            videos: 'Videos',
            audios: 'Audios',
            documents: 'Documents',
            apk: 'APKs',
            archives: 'Archives',
            file_manager: 'File Manager',
            export_settings: 'Local Cache Dir',
            sort_date: 'Date',
            sort_name: 'Name',
            sort_size: 'Size',
            search_placeholder: 'Search files... ( / )',
            new_folder: 'New Folder',
            upload_files: 'Upload',
            select_all: 'Select Page',
            select_all_pages: (n) => `Select All (${n})`,
            deselect_all: 'Deselect All',
            deleting_title: 'Deleting files...',
            stop_action: 'Stop',
            download: 'Download',
            rename: 'Rename',
            move_to: 'Move to',
            copy_to: 'Copy to',
            col_name: 'Name',
            device_disconnected: 'Device disconnected. Check USB cable or authorization.',
            reconnect: 'Reconnect',
            delete: 'Delete',
            cancel: 'Cancel',
            confirm: 'Confirm',
            home: 'Internal Storage',
            type: 'Type',
            size: 'Size',
            date: 'Date',
            resolution: 'Resolution',
            duration: 'Duration',
            location: 'Path',
            image: 'Image',
            video: 'Video',
            audio: 'Audio',
            document: 'Document',
            zip: 'Archive',
            folder: 'Folder',
            file: 'File',
            ctx_open: 'Open / Preview',
            copy_path: 'Copy Path',
            drop_anywhere: 'Drop files anywhere to upload to device',
            upload_target: 'Destination:',
            drag_and_drop: 'Click or drag files / folders here to upload',
            upload_hint: 'Supports multi-file & folder upload, auto-sorted by file type',
            upload_auto_classify: 'Auto-classify by file type → /sdcard/PC/<type>/',
            select_files: 'Select Files',
            select_folder: 'Select Folder',
            start_upload: 'Start Upload',
            empty_title: 'No Files Found',
            empty_desc: 'There are no files in this category or folder yet.',
            empty_search: 'No files match your search query.',
            items_unit: (n) => `${n} items`,
            selected_unit: (n) => `${n} selected`,
            page_info: (s, e, total) => `Showing ${s}–${e} of ${total}`,
            storage_caption: (u, t, a) => `Used ${u} GB / ${t} GB (${a} GB free)`,
            copied: 'Copied to clipboard',
            delete_confirm_title: 'Confirm Delete',
            delete_confirm_msg: (name) => `Permanently delete "${name}" from the device? This cannot be undone.`,
            batch_delete_msg: (n) => `Permanently delete ${n} selected items from the device?`,
            rename_title: 'Rename',
            new_folder_title: 'New Folder',
            export_dir_title: 'Local Cache / Export Directory',
            export_dir_desc: 'Previewed and downloaded files are stored locally at:',
            upload_success: (n) => `Uploaded ${n} file(s) to device`,
            upload_fail: 'Upload failed',
            delete_success: 'Deleted successfully',
            rename_success: 'Renamed successfully',
            mkdir_success: 'Folder created',
            export_updated: 'Directory updated',
            no_device: 'No device specified, redirecting...',
            text_truncated: 'File is large; showing first 512KB only',
            open_new_tab: 'Open in new tab',
            copy_content: 'Copy text',
            click_zoom: 'Click to zoom'
        },
        'ja': {
            title: 'Android ファイル管理',
            switch_device: 'デバイス切替',
            storage: 'ストレージ',
            categories: 'メディアと分類',
            device_storage: 'デバイスストレージ',
            images: '画像',
            videos: '動画',
            audios: '音声',
            documents: 'ドキュメント',
            apk: 'APK',
            archives: 'アーカイブ',
            file_manager: 'ファイル管理',
            export_settings: 'ローカルキャッシュ',
            sort_date: '日時順',
            sort_name: '名前順',
            sort_size: 'サイズ順',
            search_placeholder: 'ファイルを検索... ( / )',
            new_folder: '新規フォルダ',
            upload_files: 'アップロード',
            select_all: 'ページ全選択',
            select_all_pages: (n) => `すべて選択 (${n})`,
            deselect_all: '選択解除',
            deleting_title: '削除中...',
            stop_action: '停止',
            download: 'ダウンロード',
            rename: '名前変更',
            delete: '削除',
            cancel: 'キャンセル',
            confirm: '確定',
            home: '内部ストレージ',
            type: '種類',
            size: 'サイズ',
            date: '日時',
            resolution: '解像度',
            duration: '再生時間',
            location: 'パス',
            image: '画像',
            video: '動画',
            audio: '音声',
            document: 'ドキュメント',
            zip: 'アーカイブ',
            folder: 'フォルダ',
            file: 'ファイル',
            ctx_open: '開く / プレビュー',
            copy_path: 'パスをコピー',
            drop_anywhere: 'ドロップしてデバイスにアップロード',
            upload_target: '保存先：',
            drag_and_drop: 'ファイルまたはフォルダをドラッグ＆ドロップ',
            upload_hint: '複数ファイル・フォルダ対応、種類別に自動振り分け',
            upload_auto_classify: 'ファイル種類別に自動分類 → /sdcard/PC/<種類>/',
            select_files: 'ファイル選択',
            select_folder: 'フォルダ選択',
            start_upload: 'アップロード開始',
            empty_title: 'ファイルがありません',
            empty_desc: 'このカテゴリまたはフォルダにはまだファイルがありません。',
            empty_search: '検索条件に一致するファイルが見つかりません。',
            items_unit: (n) => `${n} 件`,
            selected_unit: (n) => `${n} 件選択中`,
            page_info: (s, e, total) => `${s}–${e} / 全 ${total} 件`,
            storage_caption: (u, t, a) => `使用 ${u} GB / ${t} GB（空き ${a} GB）`,
            copied: 'クリップボードにコピーしました',
            delete_confirm_title: '削除の確認',
            delete_confirm_msg: (name) => `デバイスから「${name}」を完全に削除しますか？この操作は元に戻せません。`,
            batch_delete_msg: (n) => `選択した ${n} 件をデバイスから完全に削除しますか？`,
            rename_title: '名前の変更',
            new_folder_title: '新規フォルダ',
            export_dir_title: 'ローカルキャッシュ / 保存先ディレクトリ',
            export_dir_desc: 'プレビューやダウンロードしたファイルはこのフォルダに保存されます：',
            upload_success: (n) => `${n} 件のファイルをアップロードしました`,
            upload_fail: 'アップロード失敗',
            delete_success: '削除しました',
            rename_success: '名前を変更しました',
            mkdir_success: 'フォルダを作成しました',
            export_updated: '保存先を更新しました',
            no_device: 'デバイスが未選択です。接続ページに戻ります...',
            text_truncated: 'ファイルが大きいため最初の 512KB のみ表示しています',
            open_new_tab: '新しいタブで開く',
            copy_content: '内容をコピー',
            click_zoom: 'クリックして拡大'
        },
        'ko': {
            title: 'Android 파일 관리',
            switch_device: '기기 전환',
            storage: '저장 공간',
            categories: '미디어 및 분류',
            device_storage: '기기 저장소',
            images: '이미지',
            videos: '동영상',
            audios: '오디오',
            documents: '문서',
            apk: 'APK',
            archives: '압축 파일',
            file_manager: '파일 관리자',
            export_settings: '로컬 캐시 폴더',
            sort_date: '날짜순',
            sort_name: '이름순',
            sort_size: '크기순',
            search_placeholder: '파일 검색... ( / )',
            new_folder: '새 폴더',
            upload_files: '업로드',
            select_all: '현재 페이지 선택',
            select_all_pages: (n) => `전체 선택 (${n})`,
            deselect_all: '선택 해제',
            deleting_title: '삭제 중...',
            stop_action: '중지',
            download: '다운로드',
            rename: '이름 바꾸기',
            delete: '삭제',
            cancel: '취소',
            confirm: '확인',
            home: '내부 저장소',
            type: '유형',
            size: '크기',
            date: '날짜',
            resolution: '해상도',
            duration: '길이',
            location: '경로',
            image: '이미지',
            video: '동영상',
            audio: '오디오',
            document: '문서',
            zip: '압축 파일',
            folder: '폴더',
            file: '파일',
            ctx_open: '열기 / 미리보기',
            copy_path: '경로 복사',
            drop_anywhere: '여기에 놓아 기기로 업로드',
            upload_target: '대상 경로:',
            drag_and_drop: '파일 또는 폴더를 끌어다 놓으세요',
            upload_hint: '다중 파일 및 폴더 업로드 지원, 유형별 자동 분류',
            upload_auto_classify: '파일 유형별 자동 분류 → /sdcard/PC/<유형>/',
            select_files: '파일 선택',
            select_folder: '폴더 선택',
            start_upload: '업로드 시작',
            empty_title: '파일이 없습니다',
            empty_desc: '이 카테고리나 폴더에 파일이 없습니다.',
            empty_search: '검색어와 일치하는 파일이 없습니다.',
            items_unit: (n) => `${n}개`,
            selected_unit: (n) => `${n}개 선택됨`,
            page_info: (s, e, total) => `${s}–${e} / 전체 ${total}개`,
            storage_caption: (u, t, a) => `사용 ${u} GB / ${t} GB (여유 ${a} GB)`,
            copied: '클립보드에 복사되었습니다',
            delete_confirm_title: '삭제 확인',
            delete_confirm_msg: (name) => `기기에서 "${name}"을(를) 영구적으로 삭제하시겠습니까?`,
            batch_delete_msg: (n) => `선택한 ${n}개 항목을 기기에서 영구 삭제하시겠습니까?`,
            rename_title: '이름 바꾸기',
            new_folder_title: '새 폴더',
            export_dir_title: '로컬 캐시 / 내보내기 폴더',
            export_dir_desc: '미리보기 및 다운로드한 파일이 이 PC 폴더에 저장됩니다:',
            upload_success: (n) => `${n}개 파일을 업로드했습니다`,
            upload_fail: '업로드 실패',
            delete_success: '삭제되었습니다',
            rename_success: '이름이 변경되었습니다',
            mkdir_success: '폴더가 생성되었습니다',
            export_updated: '폴더가 업데이트되었습니다',
            no_device: '기기가 지정되지 않아 연결 페이지로 이동합니다...',
            text_truncated: '파일이 커서 처음 512KB만 표시합니다',
            open_new_tab: '새 탭에서 열기',
            copy_content: '내용 복사',
            click_zoom: '클릭하여 확대'
        },
        'fr': {
            title: 'Gestionnaire Android',
            switch_device: 'Changer d’appareil',
            storage: 'Stockage',
            categories: 'Médias & Catégories',
            device_storage: 'Stockage de l’appareil',
            images: 'Images',
            videos: 'Vidéos',
            audios: 'Audio',
            documents: 'Documents',
            apk: 'APK',
            archives: 'Archives',
            file_manager: 'Fichiers',
            export_settings: 'Dossier cache local',
            sort_date: 'Date',
            sort_name: 'Nom',
            sort_size: 'Taille',
            search_placeholder: 'Rechercher... ( / )',
            new_folder: 'Nouveau dossier',
            upload_files: 'Téléverser',
            select_all: 'Tout sélectionner',
            select_all_pages: (n) => `Tout (${n})`,
            deselect_all: 'Tout désélectionner',
            deleting_title: 'Suppression...',
            stop_action: 'Arrêter',
            download: 'Télécharger',
            rename: 'Renommer',
            delete: 'Supprimer',
            cancel: 'Annuler',
            confirm: 'Confirmer',
            home: 'Stockage interne',
            type: 'Type',
            size: 'Taille',
            date: 'Date',
            resolution: 'Résolution',
            duration: 'Durée',
            location: 'Chemin',
            image: 'Image',
            video: 'Vidéo',
            audio: 'Audio',
            document: 'Document',
            zip: 'Archive',
            folder: 'Dossier',
            file: 'Fichier',
            ctx_open: 'Ouvrir / Aperçu',
            copy_path: 'Copier le chemin',
            drop_anywhere: 'Déposez les fichiers pour les envoyer sur l’appareil',
            upload_target: 'Destination :',
            drag_and_drop: 'Glissez-déposez des fichiers ou dossiers ici',
            upload_hint: 'Envoi multiple et dossiers pris en charge, triés par type',
            upload_auto_classify: 'Tri automatique par type → /sdcard/PC/<type>/',
            select_files: 'Choisir fichiers',
            select_folder: 'Choisir dossier',
            start_upload: 'Démarrer l’envoi',
            empty_title: 'Aucun fichier',
            empty_desc: 'Aucun fichier dans cette catégorie ou ce dossier.',
            empty_search: 'Aucun fichier ne correspond à votre recherche.',
            items_unit: (n) => `${n} éléments`,
            selected_unit: (n) => `${n} sélectionné(s)`,
            page_info: (s, e, total) => `${s}–${e} sur ${total}`,
            storage_caption: (u, t, a) => `Utilisé ${u} Go / ${t} Go (${a} Go libres)`,
            copied: 'Copié dans le presse-papiers',
            delete_confirm_title: 'Confirmer la suppression',
            delete_confirm_msg: (name) => `Supprimer définitivement « ${name} » de l’appareil ?`,
            batch_delete_msg: (n) => `Supprimer définitivement les ${n} éléments sélectionnés ?`,
            rename_title: 'Renommer',
            new_folder_title: 'Nouveau dossier',
            export_dir_title: 'Dossier cache / export local',
            export_dir_desc: 'Les fichiers téléchargés sont stockés localement dans :',
            upload_success: (n) => `${n} fichier(s) envoyé(s)`,
            upload_fail: 'Échec de l’envoi',
            delete_success: 'Supprimé avec succès',
            rename_success: 'Renommé avec succès',
            mkdir_success: 'Dossier créé',
            export_updated: 'Dossier mis à jour',
            no_device: 'Aucun appareil spécifié, redirection...',
            text_truncated: 'Fichier volumineux ; seuls les premiers 512 Ko sont affichés',
            open_new_tab: 'Ouvrir dans un nouvel onglet',
            copy_content: 'Copier le texte',
            click_zoom: 'Cliquer pour zoomer'
        },
        'de': {
            title: 'Android-Dateimanager',
            switch_device: 'Gerät wechseln',
            storage: 'Speicher',
            categories: 'Medien & Kategorien',
            device_storage: 'Gerätespeicher',
            images: 'Bilder',
            videos: 'Videos',
            audios: 'Audio',
            documents: 'Dokumente',
            apk: 'APKs',
            archives: 'Archive',
            file_manager: 'Dateimanager',
            export_settings: 'Lokaler Cache-Ordner',
            sort_date: 'Datum',
            sort_name: 'Name',
            sort_size: 'Größe',
            search_placeholder: 'Dateien suchen... ( / )',
            new_folder: 'Neuer Ordner',
            upload_files: 'Hochladen',
            select_all: 'Seite auswählen',
            select_all_pages: (n) => `Alle (${n})`,
            deselect_all: 'Auswahl aufheben',
            deleting_title: 'Löschen...',
            stop_action: 'Stopp',
            download: 'Herunterladen',
            rename: 'Umbenennen',
            delete: 'Löschen',
            cancel: 'Abbrechen',
            confirm: 'Bestätigen',
            home: 'Interner Speicher',
            type: 'Typ',
            size: 'Größe',
            date: 'Datum',
            resolution: 'Auflösung',
            duration: 'Dauer',
            location: 'Pfad',
            image: 'Bild',
            video: 'Video',
            audio: 'Audio',
            document: 'Dokument',
            zip: 'Archiv',
            folder: 'Ordner',
            file: 'Datei',
            ctx_open: 'Öffnen / Vorschau',
            copy_path: 'Pfad kopieren',
            drop_anywhere: 'Dateien hier ablegen zum Hochladen',
            upload_target: 'Zielordner:',
            drag_and_drop: 'Dateien oder Ordner hierher ziehen',
            upload_hint: 'Multi-Datei- & Ordner-Upload, automatisch nach Typ sortiert',
            upload_auto_classify: 'Automatisch nach Dateityp → /sdcard/PC/<Typ>/',
            select_files: 'Dateien wählen',
            select_folder: 'Ordner wählen',
            start_upload: 'Hochladen starten',
            empty_title: 'Keine Dateien gefunden',
            empty_desc: 'In dieser Kategorie oder diesem Ordner sind keine Dateien vorhanden.',
            empty_search: 'Keine Dateien entsprechen Ihrer Suche.',
            items_unit: (n) => `${n} Elemente`,
            selected_unit: (n) => `${n} ausgewählt`,
            page_info: (s, e, total) => `${s}–${e} von ${total}`,
            storage_caption: (u, t, a) => `Belegt ${u} GB / ${t} GB (${a} GB frei)`,
            copied: 'In Zwischenablage kopiert',
            delete_confirm_title: 'Löschen bestätigen',
            delete_confirm_msg: (name) => `„${name}“ endgültig vom Gerät löschen?`,
            batch_delete_msg: (n) => `${n} ausgewählte Elemente endgültig löschen?`,
            rename_title: 'Umbenennen',
            new_folder_title: 'Neuer Ordner',
            export_dir_title: 'Lokaler Cache- / Exportordner',
            export_dir_desc: 'Heruntergeladene Dateien werden lokal gespeichert unter:',
            upload_success: (n) => `${n} Datei(en) hochgeladen`,
            upload_fail: 'Upload fehlgeschlagen',
            delete_success: 'Erfolgreich gelöscht',
            rename_success: 'Erfolgreich umbenannt',
            mkdir_success: 'Ordner erstellt',
            export_updated: 'Ordner aktualisiert',
            no_device: 'Kein Gerät angegeben, Weiterleitung...',
            text_truncated: 'Datei zu groß; nur erste 512 KB angezeigt',
            open_new_tab: 'In neuem Tab öffnen',
            copy_content: 'Text kopieren',
            click_zoom: 'Zum Vergrößern klicken'
        },
        'es': {
            title: 'Gestor Android',
            switch_device: 'Cambiar dispositivo',
            storage: 'Almacenamiento',
            categories: 'Medios y categorías',
            device_storage: 'Almacenamiento del dispositivo',
            images: 'Imágenes',
            videos: 'Videos',
            audios: 'Audio',
            documents: 'Documentos',
            apk: 'APKs',
            archives: 'Comprimidos',
            file_manager: 'Archivos',
            export_settings: 'Caché local',
            sort_date: 'Fecha',
            sort_name: 'Nombre',
            sort_size: 'Tamaño',
            search_placeholder: 'Buscar archivos... ( / )',
            new_folder: 'Nueva carpeta',
            upload_files: 'Subir',
            select_all: 'Seleccionar página',
            select_all_pages: (n) => `Todos (${n})`,
            deselect_all: 'Deseleccionar',
            deleting_title: 'Eliminando...',
            stop_action: 'Detener',
            download: 'Descargar',
            rename: 'Renombrar',
            delete: 'Eliminar',
            cancel: 'Cancelar',
            confirm: 'Confirmar',
            home: 'Almacenamiento interno',
            type: 'Tipo',
            size: 'Tamaño',
            date: 'Fecha',
            resolution: 'Resolución',
            duration: 'Duración',
            location: 'Ruta',
            image: 'Imagen',
            video: 'Video',
            audio: 'Audio',
            document: 'Documento',
            zip: 'Archivo',
            folder: 'Carpeta',
            file: 'Archivo',
            ctx_open: 'Abrir / Vista previa',
            copy_path: 'Copiar ruta',
            drop_anywhere: 'Suelta los archivos para subirlos al dispositivo',
            upload_target: 'Destino:',
            drag_and_drop: 'Arrastra archivos o carpetas aquí',
            upload_hint: 'Admite múltiples archivos y carpetas, clasificados por tipo',
            upload_auto_classify: 'Clasificación automática → /sdcard/PC/<tipo>/',
            select_files: 'Elegir archivos',
            select_folder: 'Elegir carpeta',
            start_upload: 'Iniciar subida',
            empty_title: 'No hay archivos',
            empty_desc: 'No se encontraron archivos en esta categoría o carpeta.',
            empty_search: 'Ningún archivo coincide con tu búsqueda.',
            items_unit: (n) => `${n} elementos`,
            selected_unit: (n) => `${n} seleccionado(s)`,
            page_info: (s, e, total) => `${s}–${e} de ${total}`,
            storage_caption: (u, t, a) => `Usado ${u} GB / ${t} GB (${a} GB libres)`,
            copied: 'Copiado al portapapeles',
            delete_confirm_title: 'Confirmar eliminación',
            delete_confirm_msg: (name) => `¿Eliminar permanentemente "${name}" del dispositivo?`,
            batch_delete_msg: (n) => `¿Eliminar permanentemente los ${n} elementos seleccionados?`,
            rename_title: 'Renombrar',
            new_folder_title: 'Nueva carpeta',
            export_dir_title: 'Directorio de caché / exportación local',
            export_dir_desc: 'Los archivos descargados se guardan localmente en:',
            upload_success: (n) => `${n} archivo(s) subido(s)`,
            upload_fail: 'Error al subir',
            delete_success: 'Eliminado correctamente',
            rename_success: 'Renombrado correctamente',
            mkdir_success: 'Carpeta creada',
            export_updated: 'Directorio actualizado',
            no_device: 'No se especificó dispositivo, redirigiendo...',
            text_truncated: 'Archivo grande; solo se muestran los primeros 512 KB',
            open_new_tab: 'Abrir en nueva pestaña',
            copy_content: 'Copiar texto',
            click_zoom: 'Clic para ampliar'
        }
    };

    const t = (key, ...args) => {
        const entry = i18n[state.lang][key];
        return typeof entry === 'function' ? entry(...args) : (entry || key);
    };

    // DOM 引用
    const $ = (id) => document.getElementById(id);
    const els = {
        sidebar: $('sidebar'),
        sidebarOverlay: $('sidebarOverlay'),
        mobileMenuBtn: $('mobileMenuBtn'),
        phoneThumb: $('phoneThumb'),
        phoneCover: $('phone-cover'),
        thumbFallback: $('thumbFallback'),
        deviceName: $('deviceName'),
        androidBadge: $('androidBadge'),
        batteryIcon: $('batteryIcon'),
        batteryText: $('battery-text'),
        storagePercent: $('storagePercent'),
        storageBarFill: $('storageBarFill'),
        storageCaption: $('storageCaption'),
        exportSettingsBtn: $('exportSettingsBtn'),
        exportPath: $('exportPath'),
        gridBtn: $('gridBtn'),
        listBtn: $('listBtn'),
        sortField: $('sortField'),
        sortOrderBtn: $('sortOrderBtn'),
        sortOrderIcon: $('sortOrderIcon'),
        searchInput: $('searchInput'),
        clearSearchBtn: $('clearSearchBtn'),
        selectModeBtn: $('selectModeBtn'),
        refreshFilesBtn: $('refreshFilesBtn'),
        newFolderBtn: $('newFolderBtn'),
        uploadBtn: $('uploadBtn'),
        langSelect: $('langSelect'),
        themeToggle: $('themeToggle'),
        themeIcon: $('themeIcon'),
        disconnectBanner: $('disconnectBanner'),
        pathBarWrap: $('pathBarWrap'),
        goUpBtn: $('goUpBtn'),
        pathBar: $('pathBar'),
        quickPaths: $('quickPaths'),
        categoryHeading: $('categoryHeading'),
        currentCategoryTitle: $('currentCategoryTitle'),
        itemTotalPill: $('itemTotalPill'),
        batchBar: $('batchBar'),
        selectAllCheckbox: $('selectAllCheckbox'),
        selectAllPagesBtn: $('selectAllPagesBtn'),
        selectAllPagesLabel: $('selectAllPagesLabel'),
        batchCount: $('batchCount'),
        batchDownloadBtn: $('batchDownloadBtn'),
        batchMoveBtn: $('batchMoveBtn'),
        batchCopyBtn: $('batchCopyBtn'),
        batchDeleteBtn: $('batchDeleteBtn'),
        exitSelectBtn: $('exitSelectBtn'),
        listTableHeader: $('listTableHeader'),
        batchProgressModal: $('batchProgressModal'),
        batchProgressTitle: $('batchProgressTitle'),
        batchProgressLabel: $('batchProgressLabel'),
        batchProgressText: $('batchProgressText'),
        batchProgressFill: $('batchProgressFill'),
        batchProgressStop: $('batchProgressStop'),
        filesViewport: $('filesViewport'),
        gridView: $('gridView'),
        listView: $('listView'),
        paginationBar: $('paginationBar'),
        statusSummary: $('statusSummary'),
        pageSizeSelect: $('pageSizeSelect'),
        paginationInfo: $('paginationInfo'),
        pagination: $('pagination'),
        drawerBackdrop: $('drawerBackdrop'),
        previewContainer: $('previewContainer'),
        previewTitle: $('previewTitle'),
        previewContent: $('previewContent'),
        prevFileBtn: $('prevFileBtn'),
        nextFileBtn: $('nextFileBtn'),
        closePreview: $('closePreview'),
        globalDropOverlay: $('globalDropOverlay'),
        contextMenu: $('contextMenu'),
        uploadPanel: $('uploadPanel'),
        closeUpload: $('closeUpload'),
        cancelUpload: $('cancelUpload'),
        confirmUpload: $('confirmUpload'),
        uploadTargetPath: $('uploadTargetPath'),
        uploadArea: $('uploadArea'),
        selectFilesBtn: $('selectFilesBtn'),
        selectFolderBtn: $('selectFolderBtn'),
        fileInput: $('fileInput'),
        folderInput: $('folderInput'),
        uploadQueue: $('uploadQueue'),
        uploadProgress: $('uploadProgress'),
        uploadStatusLabel: $('uploadStatusLabel'),
        progressFill: $('progressFill'),
        progressText: $('progressText'),
        dialogModal: $('dialogModal'),
        dialogTitle: $('dialogTitle'),
        dialogClose: $('dialogClose'),
        dialogMessage: $('dialogMessage'),
        dialogInput: $('dialogInput'),
        dialogCancel: $('dialogCancel'),
        dialogConfirm: $('dialogConfirm'),
        lightbox: $('lightbox'),
        lightboxTitle: $('lightboxTitle'),
        lightboxImg: $('lightboxImg'),
        lightboxZoomIn: $('lightboxZoomIn'),
        lightboxZoomOut: $('lightboxZoomOut'),
        lightboxRotate: $('lightboxRotate'),
        lightboxPrev: $('lightboxPrev'),
        lightboxNext: $('lightboxNext'),
        lightboxClose: $('lightboxClose'),
        lightboxDownload: $('lightboxDownload'),
        toastContainer: $('toastContainer')
    };

    // ================= 工具函数 =================

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function showToast(message, type = 'info') {
        const iconMap = {
            success: 'fa-circle-check',
            error: 'fa-circle-exclamation',
            info: 'fa-circle-info'
        };
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.innerHTML = `<i class="fas ${iconMap[type] || iconMap.info}"></i><span>${escapeHtml(message)}</span>`;
        els.toastContainer.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(8px)';
            toast.style.transition = 'all 0.2s ease';
            setTimeout(() => toast.remove(), 220);
        }, 3000);
    }

    async function copyToClipboard(text) {
        try {
            await navigator.clipboard.writeText(text);
            showToast(t('copied'), 'success');
        } catch {
            const ta = document.createElement('textarea');
            ta.value = text;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
            showToast(t('copied'), 'success');
        }
    }

    function formatFileSize(bytes) {
        const num = Number(bytes) || 0;
        if (num < 1024) return `${num} B`;
        if (num < 1024 ** 2) return `${(num / 1024).toFixed(1)} KB`;
        if (num < 1024 ** 3) return `${(num / 1024 ** 2).toFixed(2)} MB`;
        return `${(num / 1024 ** 3).toFixed(2)} GB`;
    }

    function formatDate(ts) {
        const sec = Number(ts) || 0;
        if (!sec) return '--';
        const d = new Date(sec * 1000);
        if (Number.isNaN(d.getTime())) return '--';
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        return `${y}-${m}-${day} ${hh}:${mm}`;
    }

    function formatDuration(ms) {
        const totalSec = Math.floor((Number(ms) || 0) / 1000);
        if (!totalSec) return '';
        const h = Math.floor(totalSec / 3600);
        const m = Math.floor((totalSec % 3600) / 60);
        const s = totalSec % 60;
        const pad = (v) => String(v).padStart(2, '0');
        return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
    }

    function getExt(name) {
        const idx = (name || '').lastIndexOf('.');
        return idx >= 0 ? name.slice(idx).toLowerCase() : '';
    }

    function inferType(file) {
        if (file.is_dir || file.mime_type === 'inode/directory') return 'folder';
        const mime = (file.mime_type || '').toLowerCase();
        const ext = getExt(file._display_name || file.name);
        if (mime.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.heic'].includes(ext)) return 'image';
        if (mime.startsWith('video/') || ['.mp4', '.mkv', '.mov', '.avi', '.webm', '.flv', '.3gp'].includes(ext)) return 'video';
        if (mime.startsWith('audio/') || ['.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a'].includes(ext)) return 'audio';
        if (['.apk', '.apks', '.xapk'].includes(ext)) return 'apk';
        if (['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz'].includes(ext)) return 'zip';
        if (['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.md', '.json', '.xml', '.csv', '.log'].includes(ext) || mime.startsWith('text/')) return 'document';
        return 'file';
    }

    function getFileIconMeta(file) {
        const ext = getExt(file.name);
        switch (file.type) {
            case 'folder': return { icon: 'fas fa-folder', cls: 'folder-color' };
            case 'image': return { icon: 'fas fa-image', cls: 'image-color' };
            case 'video': return { icon: 'fas fa-film', cls: 'video-color' };
            case 'audio': return { icon: 'fas fa-music', cls: 'audio-color' };
            case 'apk': return { icon: 'fas fa-cube', cls: 'apk-color' };
            case 'zip': return { icon: 'fas fa-file-zipper', cls: 'zip-color' };
            case 'document':
                if (ext === '.pdf') return { icon: 'fas fa-file-pdf', cls: 'pdf-color' };
                if (['.doc', '.docx'].includes(ext)) return { icon: 'fas fa-file-word', cls: 'video-color' };
                if (['.xls', '.xlsx', '.csv'].includes(ext)) return { icon: 'fas fa-file-excel', cls: 'xls-color' };
                if (['.ppt', '.pptx'].includes(ext)) return { icon: 'fas fa-file-powerpoint', cls: 'ppt-color' };
                if (TEXT_EXTS.has(ext)) return { icon: 'fas fa-file-code', cls: 'txt-color' };
                return { icon: 'fas fa-file-lines', cls: 'doc-color' };
            default:
                return { icon: 'fas fa-file', cls: 'txt-color' };
        }
    }

    function buildUrls(file, category) {
        const q = `id=${encodeURIComponent(serialId)}&file_path=${encodeURIComponent(file._data)}&category=${encodeURIComponent(category)}&file_name=${encodeURIComponent(file._display_name)}`;
        return {
            thumbnail: `/api/thumbnail?${q}`,
            preview: `/api/preview?${q}`,
            download: `/api/file?${q}&download=1`,
            textPreview: `/api/text_preview?${q}`
        };
    }

    function normalizeFiles(rawList, forcedCategory = null) {
        return (rawList || []).map((raw) => {
            const type = forcedCategory && forcedCategory !== 'all' ? forcedCategory : inferType(raw);
            const catForCache = type === 'folder' ? 'folder' : `${type}s`;
            const urls = buildUrls(raw, catForCache);
            return {
                id: raw._id || raw._data,
                data: raw._data,
                name: raw._display_name,
                rawSize: Number(raw._size) || 0,
                size: type === 'folder' ? '--' : formatFileSize(raw._size),
                rawDate: Number(raw.date_added) || 0,
                date: formatDate(raw.date_added),
                type,
                mime_type: raw.mime_type || 'application/octet-stream',
                width: Number(raw.width) || 0,
                height: Number(raw.height) || 0,
                duration: Number(raw.duration) || 0,
                path: raw.path || '/',
                thumbnail: (type === 'image' || type === 'video') ? urls.thumbnail : null,
                previewUrl: urls.preview,
                downloadUrl: urls.download,
                textPreviewUrl: urls.textPreview
            };
        });
    }

    // ================= 主题与语言 =================

    function applyTheme() {
        document.documentElement.setAttribute('data-theme', state.theme);
        els.themeIcon.className = state.theme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
        localStorage.setItem('afm_theme', state.theme);
    }

    function applyLanguage() {
        document.documentElement.lang = state.lang;
        document.title = t('title');
        if (els.langSelect) els.langSelect.value = state.lang;
        els.searchInput.placeholder = t('search_placeholder');
        document.querySelectorAll('[data-lang]').forEach((el) => {
            const key = el.getAttribute('data-lang');
            if (key && typeof i18n[state.lang][key] === 'string') {
                el.textContent = i18n[state.lang][key];
            }
        });
        updateCategoryHeading();
        if (state.category === 'all') renderPathBar();
        renderFiles();
        updateBatchBar();
        localStorage.setItem('afm_lang', state.lang);
    }

    // ================= 通用模态对话框 =================

    function openDialog({ title, message = '', inputValue = null, placeholder = '', danger = false, selectStem = false }) {
        return new Promise((resolve) => {
            els.dialogTitle.textContent = title;
            if (message) {
                els.dialogMessage.textContent = message;
                els.dialogMessage.style.display = 'block';
            } else {
                els.dialogMessage.style.display = 'none';
            }

            const hasInput = inputValue !== null;
            if (hasInput) {
                els.dialogInput.style.display = 'block';
                els.dialogInput.value = inputValue;
                els.dialogInput.placeholder = placeholder;
            } else {
                els.dialogInput.style.display = 'none';
            }

            els.dialogConfirm.className = danger ? 'primary-btn danger-btn' : 'primary-btn';
            els.dialogModal.classList.add('active');

            if (hasInput) {
                setTimeout(() => {
                    els.dialogInput.focus();
                    if (selectStem) {
                        const dot = inputValue.lastIndexOf('.');
                        els.dialogInput.setSelectionRange(0, dot > 0 ? dot : inputValue.length);
                    } else {
                        els.dialogInput.select();
                    }
                }, 50);
            }

            const cleanup = (val) => {
                els.dialogModal.classList.remove('active');
                els.dialogConfirm.onclick = null;
                els.dialogCancel.onclick = null;
                els.dialogClose.onclick = null;
                els.dialogInput.onkeydown = null;
                resolve(val);
            };

            els.dialogConfirm.onclick = () => cleanup(hasInput ? els.dialogInput.value.trim() : true);
            els.dialogCancel.onclick = () => cleanup(null);
            els.dialogClose.onclick = () => cleanup(null);
            els.dialogInput.onkeydown = (e) => {
                if (e.key === 'Enter') cleanup(els.dialogInput.value.trim());
                if (e.key === 'Escape') cleanup(null);
            };
        });
    }

    // ================= 设备信息与导出目录 =================

    async function fetchDeviceInfo() {
        try {
            if (!serialId) {
                const devResp = await fetch('/api/get_device');
                const devData = await devResp.json();
                if (devData.connected && devData.devices.length > 0) {
                    serialId = devData.devices[0];
                    window.history.replaceState({}, '', `/index.html?id=${encodeURIComponent(serialId)}`);
                } else {
                    showToast(t('no_device'), 'error');
                    setTimeout(() => { window.location.href = '/'; }, 1200);
                    return false;
                }
            }

            const resp = await fetch('/api/device_info', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: serialId })
            });
            if (!resp.ok) throw new Error('Failed to load device info');
            const data = await resp.json();

            els.deviceName.textContent = data.phone_name || serialId;
            if (data.android_version) {
                els.androidBadge.textContent = `Android ${data.android_version}`;
                els.androidBadge.style.display = 'inline-flex';
            }

            const total = Number(data.storage_total_size) || 0;
            const used = Number(data.storage_use_size) || 0;
            const avail = Number(data.storage_avail_size) || Math.max(0, +(total - used).toFixed(2));
            const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
            els.storagePercent.textContent = `${pct}%`;
            els.storageBarFill.style.width = `${pct}%`;
            els.storageCaption.textContent = t('storage_caption', used, total, avail);

            const bat = Number(data.battery_use) || 0;
            els.batteryText.textContent = `${bat}%`;
            if (data.battery_charging) {
                els.batteryIcon.className = 'fas fa-bolt';
                els.batteryIcon.style.color = '#10b981';
            } else if (bat <= 20) {
                els.batteryIcon.className = 'fas fa-battery-quarter';
                els.batteryIcon.style.color = '#ef4444';
            } else if (bat <= 50) {
                els.batteryIcon.className = 'fas fa-battery-half';
                els.batteryIcon.style.color = '#f59e0b';
            } else {
                els.batteryIcon.className = 'fas fa-battery-three-quarters';
                els.batteryIcon.style.color = '#10b981';
            }

            refreshPhoneThumb();
            return true;
        } catch (err) {
            console.error(err);
            els.deviceName.textContent = serialId || 'Unknown';
            return true;
        }
    }

    function refreshPhoneThumb() {
        if (!serialId) return;
        const img = new Image();
        const url = `/screenshot/${encodeURIComponent(serialId)}?t=${Date.now()}`;
        img.onload = () => {
            els.phoneCover.src = url;
            els.phoneCover.classList.add('visible');
            els.thumbFallback.style.display = 'none';
        };
        img.src = url;
    }

    async function fetchStorageDir() {
        try {
            const resp = await fetch('/api/storagedir');
            const data = await resp.json();
            state.storageDir = data.storage_dir || '';
            els.exportPath.textContent = state.storageDir;
            els.exportPath.title = state.storageDir;
        } catch (err) {
            console.error(err);
        }
    }

    // ================= 数据加载 =================

    function renderSkeletons() {
        els.gridView.innerHTML = '';
        els.listView.innerHTML = '';
        els.paginationBar.style.display = 'none';
        for (let i = 0; i < 12; i++) {
            const sk = document.createElement('div');
            sk.className = 'skeleton-card';
            sk.innerHTML = `
                <div class="skeleton-box skeleton-thumb"></div>
                <div class="skeleton-box skeleton-line"></div>
                <div class="skeleton-box skeleton-line short"></div>
            `;
            els.gridView.appendChild(sk);
        }
        for (let i = 0; i < 8; i++) {
            const row = document.createElement('div');
            row.className = 'list-item';
            row.innerHTML = `
                <div class="skeleton-box" style="width:42px;height:42px;border-radius:9px;"></div>
                <div style="flex:1">
                    <div class="skeleton-box skeleton-line" style="width:40%;"></div>
                    <div class="skeleton-box skeleton-line short" style="width:20%;"></div>
                </div>
            `;
            els.listView.appendChild(row);
        }
    }

    function updateCategoryHeading() {
        const titleMap = {
            image: t('images'),
            video: t('videos'),
            audio: t('audios'),
            document: t('documents'),
            apk: t('apk'),
            zip: t('archives'),
            all: t('file_manager')
        };
        els.currentCategoryTitle.textContent = titleMap[state.category] || '';
        els.itemTotalPill.textContent = t('items_unit', state.totalItems);
    }

    function buildCategoryUrl({ page = state.currentPage, pageSize = state.itemsPerPage, refresh = false } = {}) {
        let base = '';
        switch (state.category) {
            case 'image': base = `/api/get_images?id=${encodeURIComponent(serialId)}`; break;
            case 'video': base = `/api/get_videos?id=${encodeURIComponent(serialId)}`; break;
            case 'audio': base = `/api/get_audios?id=${encodeURIComponent(serialId)}`; break;
            case 'document': base = `/api/get_documents?id=${encodeURIComponent(serialId)}&document_type=document`; break;
            case 'apk': base = `/api/get_documents?id=${encodeURIComponent(serialId)}&document_type=apk`; break;
            case 'zip': base = `/api/get_documents?id=${encodeURIComponent(serialId)}&document_type=zip`; break;
            case 'all': base = `/api/get_files?id=${encodeURIComponent(serialId)}&path=${encodeURIComponent(state.currentPath)}`; break;
        }
        const qs = `&page=${page}&page_size=${pageSize}&sort=${encodeURIComponent(state.sortField)}&order=${state.sortDesc ? 'desc' : 'asc'}`
            + (state.search.trim() ? `&q=${encodeURIComponent(state.search.trim())}` : '')
            + (refresh ? '&refresh=1' : '');
        return base + qs;
    }

    async function loadCurrentCategory(showSpin = false, keepPage = false) {
        if (!serialId) return;
        state.loading = true;
        if (!keepPage) {
            state.currentPage = 1;
            state.selectedPaths.clear();
        }
        updateBatchBar();
        if (showSpin) els.refreshFilesBtn.classList.add('spinning');
        renderSkeletons();

        const url = buildCategoryUrl({ page: state.currentPage, pageSize: state.itemsPerPage, refresh: showSpin });

        try {
            const resp = await fetch(url);
            if (resp.status === 401) {
                window.location.replace('/auth.html');
                return;
            }
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.details || data.error || 'Load failed');

            const isPaginated = data && !Array.isArray(data) && Array.isArray(data.items);
            const rawItems = isPaginated ? data.items : (Array.isArray(data) ? data : []);
            state.files = normalizeFiles(rawItems, state.category === 'all' ? null : state.category);
            state.filteredFiles = state.files;
            state.totalItems = isPaginated ? (data.total || 0) : state.files.length;
            state.totalSize = isPaginated
                ? (data.total_size || 0)
                : state.files.reduce((acc, f) => acc + (f.type === 'folder' ? 0 : (f.rawSize || 0)), 0);
            state.totalPages = isPaginated
                ? Math.max(1, data.total_pages || 1)
                : Math.max(1, Math.ceil(state.totalItems / state.itemsPerPage));
            if (isPaginated && data.page) state.currentPage = data.page;

            if (!state.search.trim()) {
                const countEl = document.getElementById(`count-${state.category}`);
                if (countEl) countEl.textContent = state.totalItems;
            }

            updateCategoryHeading();
            renderFiles();
            updateBatchBar();
        } catch (err) {
            console.error(err);
            state.files = [];
            state.filteredFiles = [];
            state.totalItems = 0;
            state.totalSize = 0;
            state.totalPages = 1;
            renderFiles();
            showToast(err.message || '加载文件列表失败', 'error');
        } finally {
            state.loading = false;
            if (showSpin) setTimeout(() => els.refreshFilesBtn.classList.remove('spinning'), 300);
        }
    }

    function applyFilterAndSort() {
        loadCurrentCategory(false, false);
    }

    // ================= 路径面包屑 =================

    function findAllowedRootFor(path) {
        const norm = path.replace(/\/+$/, '');
        return state.allowedFolders.find((root) => norm === root || norm.startsWith(root + '/')) || '';
    }

    function renderPathBar() {
        els.pathBar.innerHTML = '';
        const lockRoot = state.rootFolderLock ? state.rootFolderLock.replace(/\/+$/, '') : '';
        const normalized = state.currentPath.replace(/\/+$/, '') || (lockRoot || '/sdcard');

        // 多文件夹授权模式
        if (state.allowedFolders.length > 1) {
            const matchedRoot = findAllowedRootFor(normalized);
            const homeEl = document.createElement('div');
            homeEl.className = `path-item ${!matchedRoot ? 'current' : ''}`;
            homeEl.innerHTML = `<i class="fas fa-folder-tree"></i><span>${escapeHtml(t('home'))}</span>`;
            if (matchedRoot) {
                homeEl.addEventListener('click', () => navigateToPath('/sdcard/'));
            }
            els.pathBar.appendChild(homeEl);

            if (matchedRoot) {
                const rootLabel = matchedRoot.split('/').filter(Boolean).pop() || matchedRoot;
                const rel = normalized.slice(matchedRoot.length).replace(/^\/+/, '');
                const relParts = rel ? rel.split('/').filter(Boolean) : [];

                const sep0 = document.createElement('span');
                sep0.className = 'path-sep';
                sep0.innerHTML = '<i class="fas fa-chevron-right"></i>';
                els.pathBar.appendChild(sep0);

                const rootItem = document.createElement('div');
                rootItem.className = `path-item ${relParts.length === 0 ? 'current' : ''}`;
                rootItem.textContent = rootLabel;
                if (relParts.length > 0) {
                    rootItem.addEventListener('click', () => navigateToPath(matchedRoot + '/'));
                }
                els.pathBar.appendChild(rootItem);

                let acc = matchedRoot;
                relParts.forEach((part, idx) => {
                    acc += '/' + part;
                    const sep = document.createElement('span');
                    sep.className = 'path-sep';
                    sep.innerHTML = '<i class="fas fa-chevron-right"></i>';
                    els.pathBar.appendChild(sep);

                    const targetPath = acc + '/';
                    const item = document.createElement('div');
                    const isLast = idx === relParts.length - 1;
                    item.className = `path-item ${isLast ? 'current' : ''}`;
                    item.textContent = part;
                    if (!isLast) {
                        item.addEventListener('click', () => navigateToPath(targetPath));
                    }
                    els.pathBar.appendChild(item);
                });
            }
            return;
        }

        if (lockRoot) {
            const rootName = lockRoot.split('/').filter(Boolean).pop() || lockRoot;
            const rel = normalized.startsWith(lockRoot)
                ? normalized.slice(lockRoot.length).replace(/^\/+/, '')
                : '';
            const relParts = rel ? rel.split('/').filter(Boolean) : [];

            const homeEl = document.createElement('div');
            homeEl.className = `path-item ${relParts.length === 0 ? 'current' : ''}`;
            homeEl.innerHTML = `<i class="fas fa-folder-open"></i><span>${escapeHtml(rootName)}</span>`;
            if (relParts.length > 0) {
                homeEl.addEventListener('click', () => navigateToPath(lockRoot + '/'));
            }
            els.pathBar.appendChild(homeEl);

            let acc = lockRoot;
            relParts.forEach((part, idx) => {
                acc += '/' + part;
                const sep = document.createElement('span');
                sep.className = 'path-sep';
                sep.innerHTML = '<i class="fas fa-chevron-right"></i>';
                els.pathBar.appendChild(sep);

                const targetPath = acc + '/';
                const item = document.createElement('div');
                const isLast = idx === relParts.length - 1;
                item.className = `path-item ${isLast ? 'current' : ''}`;
                item.textContent = part;
                if (!isLast) {
                    item.addEventListener('click', () => navigateToPath(targetPath));
                }
                els.pathBar.appendChild(item);
            });
            return;
        }

        const parts = normalized.split('/').filter(Boolean);

        const homeEl = document.createElement('div');
        homeEl.className = `path-item ${normalized === '/sdcard' ? 'current' : ''}`;
        homeEl.innerHTML = `<i class="fas fa-hard-drive"></i><span>${escapeHtml(t('home'))}</span>`;
        if (normalized !== '/sdcard') {
            homeEl.addEventListener('click', () => navigateToPath('/sdcard/'));
        }
        els.pathBar.appendChild(homeEl);

        let acc = '';
        parts.forEach((part, idx) => {
            acc += '/' + part;
            if (idx === 0 && part === 'sdcard') return; // 已由“内部存储”代表
            const sep = document.createElement('span');
            sep.className = 'path-sep';
            sep.innerHTML = '<i class="fas fa-chevron-right"></i>';
            els.pathBar.appendChild(sep);

            const targetPath = acc + '/';
            const item = document.createElement('div');
            const isLast = idx === parts.length - 1;
            item.className = `path-item ${isLast ? 'current' : ''}`;
            item.textContent = part;
            if (!isLast) {
                item.addEventListener('click', () => navigateToPath(targetPath));
            }
            els.pathBar.appendChild(item);
        });
    }

    function navigateToPath(path) {
        const lockRoot = state.rootFolderLock ? state.rootFolderLock.replace(/\/+$/, '') : '';
        let next = path.endsWith('/') ? path : `${path}/`;
        if (state.allowedFolders.length > 1) {
            const normNext = next.replace(/\/+$/, '');
            if (normNext !== '/sdcard' && !findAllowedRootFor(normNext)) {
                next = '/sdcard/';
            }
        } else if (lockRoot) {
            const normNext = next.replace(/\/+$/, '');
            if (normNext !== lockRoot && !normNext.startsWith(lockRoot + '/')) {
                next = lockRoot + '/';
            }
        }
        state.currentPath = next;
        renderPathBar();
        if (els.goUpBtn) {
            const norm = state.currentPath.replace(/\/+$/, '') || '/';
            if (state.allowedFolders.length > 1) {
                els.goUpBtn.disabled = (norm === '/' || norm === '/sdcard');
            } else {
                els.goUpBtn.disabled = lockRoot ? (norm === lockRoot) : (norm === '/' || norm === '/sdcard');
            }
        }
        if (els.quickPaths) {
            els.quickPaths.querySelectorAll('.quick-path-chip').forEach((chip) => {
                chip.classList.toggle('active', state.currentPath === chip.dataset.path);
            });
        }
        loadCurrentCategory();
    }

    // ================= 渲染文件列表 =================

    function getCurrentPageFiles() {
        return state.filteredFiles;
    }

    function updateStatusSummary() {
        if (!els.statusSummary) return;
        const selCount = state.selectedPaths.size;
        if (selCount > 0) {
            els.statusSummary.textContent = `${t('items_unit', state.totalItems)} · ${formatFileSize(state.totalSize)}  |  ${t('selected_unit', selCount)}`;
        } else {
            els.statusSummary.textContent = `${t('items_unit', state.totalItems)} · ${formatFileSize(state.totalSize)}`;
        }
    }

    function renderFiles() {
        const pageFiles = getCurrentPageFiles();
        els.gridView.innerHTML = '';
        els.listView.innerHTML = '';

        els.filesViewport.classList.toggle('select-mode', state.selectMode);
        if (els.listTableHeader) {
            els.listTableHeader.style.display = (state.view === 'list' && pageFiles.length > 0) ? 'grid' : 'none';
        }
        updateStatusSummary();

        if (pageFiles.length === 0) {
            const emptyHtml = `
                <div class="empty-state">
                    <div class="empty-icon"><i class="fas fa-folder-open"></i></div>
                    <h3>${escapeHtml(t('empty_title'))}</h3>
                    <p>${escapeHtml(state.search ? t('empty_search') : t('empty_desc'))}</p>
                </div>
            `;
            els.gridView.innerHTML = emptyHtml;
            els.listView.innerHTML = emptyHtml;
            els.pagination.innerHTML = '';
            els.paginationInfo.textContent = '';
            return;
        }

        if (state.view === 'grid') {
            pageFiles.forEach((file) => els.gridView.appendChild(createGridCard(file)));
        } else {
            pageFiles.forEach((file) => els.listView.appendChild(createListRow(file)));
        }

        renderPagination();
    }

    function toggleSelection(file) {
        if (state.selectedPaths.has(file.data)) {
            state.selectedPaths.delete(file.data);
        } else {
            state.selectedPaths.add(file.data);
        }
        updateBatchBar();
        renderFiles();
    }

    function updateBatchBar() {
        const count = state.selectedPaths.size;
        const show = state.selectMode || count > 0;
        els.batchBar.style.display = show ? 'flex' : 'none';
        els.selectModeBtn.classList.toggle('active', state.selectMode);
        els.batchCount.textContent = t('selected_unit', count);

        const pageFiles = getCurrentPageFiles();
        const allPageSelected = pageFiles.length > 0 && pageFiles.every((f) => state.selectedPaths.has(f.data));
        els.selectAllCheckbox.checked = allPageSelected;

        const totalCount = state.totalItems;
        const allPagesSelected = totalCount > 0 && state.selectedPaths.size >= totalCount;
        if (els.selectAllPagesBtn && els.selectAllPagesLabel) {
            els.selectAllPagesBtn.style.display = totalCount > 0 ? 'inline-flex' : 'none';
            els.selectAllPagesLabel.textContent = allPagesSelected
                ? t('deselect_all')
                : t('select_all_pages', totalCount);
        }
    }

    function createGridCard(file) {
        const card = document.createElement('div');
        const isSelected = state.selectedPaths.has(file.data);
        card.className = `file-card ${isSelected ? 'selected' : ''}`;

        const iconMeta = getFileIconMeta(file);
        const durStr = file.type === 'video' && file.duration ? formatDuration(file.duration) : '';
        const extLabel = file.type !== 'folder' ? getExt(file.name).replace('.', '') : '';

        card.innerHTML = `
            <div class="card-select-box" title="选择">${isSelected ? '<i class="fas fa-check"></i>' : ''}</div>
            <div class="card-quick-actions">
                ${file.type !== 'folder' ? '<button class="quick-btn dl" title="下载"><i class="fas fa-download"></i></button>' : ''}
                <button class="quick-btn ren" title="重命名"><i class="fas fa-pen"></i></button>
                <button class="quick-btn del" title="删除"><i class="fas fa-trash-can"></i></button>
            </div>
            <div class="thumbnail-container">
                ${file.thumbnail
                    ? `<img src="${file.thumbnail}" alt="${escapeHtml(file.name)}" class="thumbnail" loading="lazy">`
                    : `<i class="${iconMeta.icon} file-icon ${iconMeta.cls}"></i>`}
                ${!file.thumbnail && extLabel ? `<span class="ext-badge">${escapeHtml(extLabel)}</span>` : ''}
                ${file.type === 'video' ? `<span class="video-badge"><i class="fas fa-play"></i>${durStr ? ` ${durStr}` : ''}</span>` : ''}
            </div>
            <div class="file-name" title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</div>
            <div class="file-sub">
                <span>${escapeHtml(file.size)}</span>
                <span>${escapeHtml(t(file.type))}</span>
            </div>
        `;

        // 缩略图淡入与失败降级
        const imgEl = card.querySelector('.thumbnail');
        if (imgEl) {
            if (imgEl.complete && imgEl.naturalWidth > 0) imgEl.classList.add('loaded');
            imgEl.addEventListener('load', () => imgEl.classList.add('loaded'));
            imgEl.addEventListener('error', () => {
                imgEl.replaceWith(Object.assign(document.createElement('i'), {
                    className: `${iconMeta.icon} file-icon ${iconMeta.cls}`
                }));
            });
        }

        // 选择框点击
        card.querySelector('.card-select-box').addEventListener('click', (e) => {
            e.stopPropagation();
            toggleSelection(file);
        });

        // 快捷按钮
        const dlBtn = card.querySelector('.quick-btn.dl');
        if (dlBtn) dlBtn.addEventListener('click', (e) => { e.stopPropagation(); downloadFile(file); });
        card.querySelector('.quick-btn.ren').addEventListener('click', (e) => { e.stopPropagation(); promptRename(file); });
        card.querySelector('.quick-btn.del').addEventListener('click', (e) => { e.stopPropagation(); promptDelete(file); });

        // 卡片点击
        card.addEventListener('click', () => {
            if (state.selectMode) {
                toggleSelection(file);
            } else if (file.type === 'folder') {
                navigateToPath(file.data);
            } else {
                openPreview(file);
            }
        });

        // 右键菜单
        card.addEventListener('contextmenu', (e) => openContextMenu(e, file));
        return card;
    }

    function createListRow(file) {
        const row = document.createElement('div');
        const isSelected = state.selectedPaths.has(file.data);
        row.className = `list-item ${isSelected ? 'selected' : ''}`;
        const iconMeta = getFileIconMeta(file);

        row.innerHTML = `
            <input type="checkbox" class="list-checkbox" ${isSelected ? 'checked' : ''}>
            <div class="list-main-cell">
                <div class="list-thumbnail">
                    ${file.thumbnail
                        ? `<img src="${file.thumbnail}" alt="${escapeHtml(file.name)}" loading="lazy">`
                        : `<i class="${iconMeta.icon} list-icon ${iconMeta.cls}"></i>`}
                </div>
                <div class="list-name" title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</div>
            </div>
            <div class="list-col-cell lth-type">${escapeHtml(t(file.type))}</div>
            <div class="list-col-cell lth-size">${escapeHtml(file.size)}</div>
            <div class="list-col-cell lth-date">${escapeHtml(file.date)}</div>
            <div class="list-actions">
                ${file.type !== 'folder' ? '<button class="list-act-btn dl" title="下载"><i class="fas fa-download"></i></button>' : ''}
                <button class="list-act-btn ren" title="重命名"><i class="fas fa-pen"></i></button>
                <button class="list-act-btn del" title="删除"><i class="fas fa-trash-can"></i></button>
            </div>
        `;

        const imgEl = row.querySelector('.list-thumbnail img');
        if (imgEl) {
            imgEl.addEventListener('error', () => {
                imgEl.replaceWith(Object.assign(document.createElement('i'), {
                    className: `${iconMeta.icon} list-icon ${iconMeta.cls}`
                }));
            });
        }

        row.querySelector('.list-checkbox').addEventListener('click', (e) => {
            e.stopPropagation();
            toggleSelection(file);
        });

        const dlBtn = row.querySelector('.list-act-btn.dl');
        if (dlBtn) dlBtn.addEventListener('click', (e) => { e.stopPropagation(); downloadFile(file); });
        row.querySelector('.list-act-btn.ren').addEventListener('click', (e) => { e.stopPropagation(); promptRename(file); });
        row.querySelector('.list-act-btn.del').addEventListener('click', (e) => { e.stopPropagation(); promptDelete(file); });

        row.addEventListener('click', () => {
            if (state.selectMode) {
                toggleSelection(file);
            } else if (file.type === 'folder') {
                navigateToPath(file.data);
            } else {
                openPreview(file);
            }
        });

        row.addEventListener('contextmenu', (e) => openContextMenu(e, file));
        return row;
    }

    function renderPagination() {
        const total = state.totalItems;
        const totalPages = state.totalPages;
        els.paginationBar.style.display = 'flex';
        if (totalPages <= 1) {
            els.paginationInfo.textContent = '';
            els.pagination.innerHTML = '';
            return;
        }
        const start = (state.currentPage - 1) * state.itemsPerPage + 1;
        const end = Math.min(total, state.currentPage * state.itemsPerPage);
        els.paginationInfo.textContent = t('page_info', start, end, total);

        els.pagination.innerHTML = '';
        const addBtn = (html, page, disabled = false, active = false) => {
            const btn = document.createElement('button');
            btn.className = `page-btn ${disabled ? 'disabled' : ''} ${active ? 'active' : ''}`;
            btn.innerHTML = html;
            if (!disabled && !active) {
                btn.addEventListener('click', () => {
                    state.currentPage = page;
                    loadCurrentCategory(false, true);
                    els.filesViewport.scrollTop = 0;
                });
            }
            els.pagination.appendChild(btn);
        };

        addBtn('<i class="fas fa-chevron-left"></i>', state.currentPage - 1, state.currentPage === 1);

        const maxButtons = 5;
        let startPage = Math.max(1, state.currentPage - 2);
        let endPage = Math.min(totalPages, startPage + maxButtons - 1);
        startPage = Math.max(1, endPage - maxButtons + 1);

        for (let p = startPage; p <= endPage; p++) {
            addBtn(String(p), p, false, p === state.currentPage);
        }

        addBtn('<i class="fas fa-chevron-right"></i>', state.currentPage + 1, state.currentPage === totalPages);
    }

    // ================= 预览抽屉与灯箱 =================

    function stopActiveMedia() {
        els.previewContent.querySelectorAll('video, audio').forEach((m) => {
            try { m.pause(); m.src = ''; } catch (_) {}
        });
    }

    function closePreviewDrawer() {
        stopActiveMedia();
        state.previewFile = null;
        els.previewContainer.classList.remove('active');
        els.drawerBackdrop.classList.remove('active');
    }

    function getPreviewableFiles() {
        return state.filteredFiles.filter((f) => f.type !== 'folder');
    }

    function navigatePreview(delta) {
        if (!state.previewFile) return;
        const list = getPreviewableFiles();
        const idx = list.findIndex((f) => f.data === state.previewFile.data);
        if (idx < 0) return;
        const nextIdx = (idx + delta + list.length) % list.length;
        openPreview(list[nextIdx]);
    }

    async function openPreview(file) {
        stopActiveMedia();
        state.previewFile = file;

        const iconMeta = getFileIconMeta(file);
        els.previewTitle.innerHTML = `<i class="${iconMeta.icon} ${iconMeta.cls}"></i><span title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</span>`;

        const previewList = getPreviewableFiles();
        const showNav = previewList.length > 1;
        els.prevFileBtn.style.display = showNav ? 'inline-flex' : 'none';
        els.nextFileBtn.style.display = showNav ? 'inline-flex' : 'none';

        els.previewContent.innerHTML = '';

        // 1. 媒体/文档预览区域
        const ext = getExt(file.name);
        if (file.type === 'image') {
            const box = document.createElement('div');
            box.className = 'preview-media-box';
            box.style.minHeight = '220px';
            const loader = document.createElement('div');
            loader.className = 'preview-loading';
            loader.innerHTML = '<i class="fas fa-spinner fa-spin"></i><span>Loading...</span>';
            const img = document.createElement('img');
            img.src = file.previewUrl;
            img.alt = file.name;
            img.className = 'preview-image';
            img.title = t('click_zoom');
            img.onload = () => loader.remove();
            img.onerror = () => { loader.innerHTML = '<i class="fas fa-triangle-exclamation"></i><span>Failed to load</span>'; };
            img.addEventListener('click', () => openLightbox(file));
            box.append(loader, img);
            els.previewContent.appendChild(box);
        } else if (file.type === 'video') {
            const box = document.createElement('div');
            box.className = 'preview-media-box';
            box.innerHTML = `
                <div class="preview-loading"><i class="fas fa-spinner fa-spin"></i><span>Loading video...</span></div>
                <video controls preload="metadata" class="preview-video"><source src="${file.previewUrl}" type="${escapeHtml(file.mime_type)}"></video>
            `;
            const vid = box.querySelector('video');
            const loader = box.querySelector('.preview-loading');
            vid.addEventListener('loadeddata', () => loader.remove());
            vid.addEventListener('error', () => { loader.innerHTML = '<i class="fas fa-triangle-exclamation"></i><span>Failed to load</span>'; });
            els.previewContent.appendChild(box);
        } else if (file.type === 'audio') {
            const box = document.createElement('div');
            box.className = 'preview-media-box preview-audio-box';
            box.innerHTML = `
                <div class="audio-disc"><i class="fas fa-music"></i></div>
                <audio controls preload="metadata"><source src="${file.previewUrl}" type="${escapeHtml(file.mime_type)}"></audio>
            `;
            els.previewContent.appendChild(box);
        } else if (ext === '.pdf') {
            const box = document.createElement('div');
            box.className = 'preview-media-box';
            box.innerHTML = `
                <div class="preview-loading"><i class="fas fa-spinner fa-spin"></i><span>Loading PDF...</span></div>
                <iframe src="${file.previewUrl}" class="preview-pdf-frame" title="${escapeHtml(file.name)}"></iframe>
            `;
            const iframe = box.querySelector('iframe');
            const loader = box.querySelector('.preview-loading');
            iframe.addEventListener('load', () => loader.remove());
            els.previewContent.appendChild(box);
        } else if (TEXT_EXTS.has(ext) || (file.mime_type && file.mime_type.startsWith('text/'))) {
            const box = document.createElement('div');
            box.className = 'preview-text-box';
            box.innerHTML = `
                <div class="preview-text-toolbar">
                    <span id="textPreviewMeta">Loading...</span>
                    <button class="copy-path-inline" id="copyTextBtn"><i class="fas fa-copy"></i> ${escapeHtml(t('copy_content'))}</button>
                </div>
                <pre class="preview-text-pre" id="textPreviewPre">...</pre>
            `;
            els.previewContent.appendChild(box);
            fetch(file.textPreviewUrl)
                .then((r) => r.json())
                .then((res) => {
                    if (state.previewFile !== file) return;
                    const pre = box.querySelector('#textPreviewPre');
                    const meta = box.querySelector('#textPreviewMeta');
                    if (res.error) {
                        pre.textContent = res.error;
                        meta.textContent = 'Error';
                    } else {
                        pre.textContent = res.content;
                        meta.textContent = res.truncated ? t('text_truncated') : formatFileSize(res.size);
                        box.querySelector('#copyTextBtn').onclick = () => copyToClipboard(res.content);
                    }
                })
                .catch(() => {
                    const pre = box.querySelector('#textPreviewPre');
                    if (pre) pre.textContent = 'Failed to load text preview.';
                });
        } else {
            const box = document.createElement('div');
            box.className = 'preview-media-box preview-hero-icon';
            box.innerHTML = `
                <i class="${iconMeta.icon} ${iconMeta.cls}"></i>
                <div style="font-weight:600;word-break:break-all;">${escapeHtml(file.name)}</div>
                <div style="font-size:12.5px;color:var(--text-muted);">${escapeHtml(file.size)}</div>
            `;
            els.previewContent.appendChild(box);
        }

        // 2. 元数据面板
        const details = document.createElement('div');
        details.className = 'preview-details';
        const rows = [
            [t('type'), t(file.type)],
            [t('size'), file.size],
            [t('date'), file.date]
        ];
        if (file.width && file.height) rows.push([t('resolution'), `${file.width} × ${file.height}`]);
        if (file.duration) rows.push([t('duration'), formatDuration(file.duration)]);

        rows.forEach(([label, val]) => {
            const item = document.createElement('div');
            item.className = 'detail-item';
            item.innerHTML = `<span class="detail-label">${escapeHtml(label)}</span><span class="detail-value">${escapeHtml(val)}</span>`;
            details.appendChild(item);
        });

        const pathRow = document.createElement('div');
        pathRow.className = 'detail-item';
        pathRow.innerHTML = `
            <span class="detail-label">${escapeHtml(t('location'))}</span>
            <span class="detail-value">${escapeHtml(file.data)}<button class="copy-path-inline" title="${escapeHtml(t('copy_path'))}"><i class="fas fa-copy"></i></button></span>
        `;
        pathRow.querySelector('.copy-path-inline').addEventListener('click', () => copyToClipboard(file.data));
        details.appendChild(pathRow);
        els.previewContent.appendChild(details);

        // 3. 操作按钮（安全事件绑定，无内联 onclick）
        const actions = document.createElement('div');
        actions.className = 'file-actions';

        const dlBtn = document.createElement('button');
        dlBtn.className = 'action-btn primary';
        dlBtn.innerHTML = `<i class="fas fa-download"></i><span>${escapeHtml(t('download'))}</span>`;
        dlBtn.addEventListener('click', () => downloadFile(file));

        const renBtn = document.createElement('button');
        renBtn.className = 'action-btn';
        renBtn.innerHTML = `<i class="fas fa-pen"></i><span>${escapeHtml(t('rename'))}</span>`;
        renBtn.addEventListener('click', () => promptRename(file));

        const delBtn = document.createElement('button');
        delBtn.className = 'action-btn danger';
        delBtn.innerHTML = `<i class="fas fa-trash-can"></i><span>${escapeHtml(t('delete'))}</span>`;
        delBtn.addEventListener('click', () => promptDelete(file));

        actions.append(dlBtn, renBtn, delBtn);
        els.previewContent.appendChild(actions);

        els.previewContainer.classList.add('active');
        els.drawerBackdrop.classList.add('active');
    }

    function openLightbox(file) {
        const imgs = state.filteredFiles.filter((f) => f.type === 'image');
        state.lightboxFiles = imgs;
        state.lightboxIndex = imgs.findIndex((f) => f.data === file.data);
        state.lightboxZoom = 1;
        state.lightboxRotate = 0;
        renderLightbox();
        els.lightbox.classList.add('active');
    }

    function applyLightboxTransform() {
        els.lightboxImg.style.transform = `scale(${state.lightboxZoom}) rotate(${state.lightboxRotate}deg)`;
        els.lightboxImg.style.transition = 'transform 0.2s ease';
    }

    function renderLightbox() {
        const file = state.lightboxFiles[state.lightboxIndex];
        if (!file) return;
        state.lightboxZoom = 1;
        state.lightboxRotate = 0;
        applyLightboxTransform();
        els.lightboxTitle.textContent = `${file.name} (${state.lightboxIndex + 1} / ${state.lightboxFiles.length})`;
        els.lightboxImg.src = file.previewUrl;
        els.lightboxDownload.onclick = () => downloadFile(file);
        const multi = state.lightboxFiles.length > 1;
        els.lightboxPrev.style.display = multi ? 'block' : 'none';
        els.lightboxNext.style.display = multi ? 'block' : 'none';
    }

    function closeLightbox() {
        els.lightbox.classList.remove('active');
        els.lightboxImg.src = '';
    }

    // ================= 文件操作（下载 / 重命名 / 删除 / 新建文件夹） =================

    function downloadFile(file) {
        const a = document.createElement('a');
        a.href = file.downloadUrl;
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
    }

    async function promptRename(file) {
        const newName = await openDialog({
            title: t('rename_title'),
            inputValue: file.name,
            selectStem: file.type !== 'folder'
        });
        if (!newName || newName === file.name) return;

        try {
            const resp = await fetch(`/api/rename_file?id=${encodeURIComponent(serialId)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ old_path: file.data, new_name: newName })
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Rename failed');
            showToast(t('rename_success'), 'success');
            if (state.previewFile && state.previewFile.data === file.data) closePreviewDrawer();
            loadCurrentCategory();
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    async function promptDelete(file) {
        const ok = await openDialog({
            title: t('delete_confirm_title'),
            message: t('delete_confirm_msg', file.name),
            danger: true
        });
        if (!ok) return;

        try {
            const resp = await fetch(`/api/delete_file?id=${encodeURIComponent(serialId)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ data: file.data })
            });
            const res = await resp.json();
            if (!resp.ok) throw new Error(res.details || res.error || 'Delete failed');
            showToast(t('delete_success'), 'success');
            if (state.previewFile && state.previewFile.data === file.data) closePreviewDrawer();
            loadCurrentCategory();
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    async function batchDelete() {
        const paths = Array.from(state.selectedPaths);
        if (!paths.length) return;
        const ok = await openDialog({
            title: t('delete_confirm_title'),
            message: t('batch_delete_msg', paths.length),
            danger: true
        });
        if (!ok) return;

        let aborted = false;
        els.batchProgressTitle.textContent = t('deleting_title');
        els.batchProgressFill.style.width = '0%';
        els.batchProgressText.textContent = `0% (0/${paths.length})`;
        els.batchProgressLabel.textContent = paths[0].split('/').pop() || paths[0];
        els.batchProgressStop.disabled = false;
        els.batchProgressStop.onclick = () => {
            aborted = true;
            els.batchProgressStop.disabled = true;
        };
        els.batchProgressModal.classList.add('active');

        const chunkSize = paths.length <= 15 ? 1 : 3;
        let deletedTotal = 0;
        let processed = 0;
        let failedTotal = 0;

        try {
            for (let i = 0; i < paths.length; i += chunkSize) {
                if (aborted) break;
                const chunk = paths.slice(i, i + chunkSize);
                const lastItem = chunk[chunk.length - 1];
                els.batchProgressLabel.textContent = lastItem.split('/').pop() || lastItem;

                const resp = await fetch(`/api/batch_delete?id=${encodeURIComponent(serialId)}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ paths: chunk })
                });
                const data = await resp.json();
                if (!resp.ok) throw new Error(data.error || 'Batch delete failed');

                deletedTotal += data.deleted_count || 0;
                failedTotal += (data.failed && data.failed.length) || 0;
                processed += chunk.length;

                const pct = Math.round((processed / paths.length) * 100);
                els.batchProgressFill.style.width = `${pct}%`;
                els.batchProgressText.textContent = `${pct}% (${processed}/${paths.length})`;
            }

            if (failedTotal > 0) {
                showToast(`${t('delete_success')} (${deletedTotal}), ${failedTotal} failed`, 'error');
            } else {
                showToast(`${t('delete_success')} (${deletedTotal})`, 'success');
            }
            state.selectedPaths.clear();
            state.selectMode = false;
            updateBatchBar();
            loadCurrentCategory();
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            els.batchProgressModal.classList.remove('active');
            els.batchProgressStop.onclick = null;
        }
    }

    async function batchDownload() {
        const selected = state.files.filter((f) => state.selectedPaths.has(f.data) && f.type !== 'folder');
        if (!selected.length) return;
        if (selected.length === 1) {
            downloadFile(selected[0]);
            return;
        }
        showToast(state.lang === 'zh-CN' ? `正在打包下载 ${selected.length} 个文件...` : `Zipping ${selected.length} files...`, 'info');
        try {
            const resp = await fetch(`/api/batch_zip?id=${encodeURIComponent(serialId)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    items: selected.map((f) => ({
                        file_path: f.data,
                        file_name: f.name,
                        category: `${f.type}s`
                    }))
                })
            });
            if (!resp.ok) throw new Error('ZIP download failed');
            const blob = await resp.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `AndroidFiles_${selected.length}.zip`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    async function promptCopyMove(paths, mode = 'move') {
        if (!paths || !paths.length) return;
        const defaultTarget = state.category === 'all' ? state.currentPath : '/sdcard/Download/';
        const targetDir = await openDialog({
            title: mode === 'move' ? (state.lang === 'zh-CN' ? '移动到目录' : 'Move to folder') : (state.lang === 'zh-CN' ? '复制到目录' : 'Copy to folder'),
            inputValue: defaultTarget,
            placeholder: '/sdcard/Download/'
        });
        if (!targetDir) return;
        try {
            const resp = await fetch(`/api/copy_move?id=${encodeURIComponent(serialId)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ paths, target_dir: targetDir, mode })
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Operation failed');
            showToast(state.lang === 'zh-CN' ? `操作完成 (${data.count})` : `Done (${data.count})`, 'success');
            state.selectedPaths.clear();
            state.selectMode = false;
            updateBatchBar();
            loadCurrentCategory();
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    async function promptNewFolder() {
        const name = await openDialog({
            title: t('new_folder_title'),
            inputValue: '',
            placeholder: 'New Folder'
        });
        if (!name) return;
        try {
            const resp = await fetch(`/api/mkdir?id=${encodeURIComponent(serialId)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: state.currentPath, name })
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Create folder failed');
            showToast(t('mkdir_success'), 'success');
            loadCurrentCategory();
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    async function promptExportDir() {
        const newDir = await openDialog({
            title: t('export_dir_title'),
            message: t('export_dir_desc'),
            inputValue: state.storageDir
        });
        if (!newDir || newDir === state.storageDir) return;
        try {
            const resp = await fetch('/api/storagedir', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ storage_dir: newDir })
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Update failed');
            state.storageDir = data.storage_dir;
            els.exportPath.textContent = state.storageDir;
            showToast(t('export_updated'), 'success');
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    // ================= 上传队列与拖拽 =================

    function classifyUploadFile(file) {
        const mime = (file.type || '').toLowerCase();
        const ext = getExt(file.name);
        if (mime.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.heic', '.heif', '.svg'].includes(ext)) return 'image';
        if (mime.startsWith('video/') || ['.mp4', '.mkv', '.mov', '.avi', '.webm', '.flv', '.3gp', '.wmv', '.m4v'].includes(ext)) return 'video';
        if (mime.startsWith('audio/') || ['.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a', '.wma', '.opus'].includes(ext)) return 'audio';
        if (['.apk', '.apks', '.xapk'].includes(ext)) return 'apk';
        if (['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz', '.tgz'].includes(ext)) return 'zip';
        if (
            mime.startsWith('text/') ||
            ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.md', '.json', '.xml', '.csv', '.log', '.rtf', '.odt', '.ods', '.odp'].includes(ext)
        ) {
            return 'document';
        }
        return 'other';
    }

    function getUploadRootName() {
        return (serialId === 'local' || state.accessScope) ? 'Uploads' : 'PC';
    }

    function getFileUploadTarget(entry) {
        const fileCat = classifyUploadFile(entry.file);
        const targetDir = (state.category === 'all')
            ? state.currentPath
            : `/sdcard/${getUploadRootName()}/${fileCat}/`;
        return { category: fileCat, targetDir };
    }

    function updateUploadTargetHeader() {
        if (state.category === 'all') {
            els.uploadTargetPath.textContent = state.currentPath;
        } else {
            els.uploadTargetPath.textContent = t('upload_auto_classify').replace('/sdcard/PC/', `/sdcard/${getUploadRootName()}/`);
        }
    }

    function enqueueFiles(rawFilesOrEntries) {
        for (const item of rawFilesOrEntries) {
            if (item && item.file instanceof File) {
                state.uploadQueue.push({
                    file: item.file,
                    relativePath: item.relativePath || item.file.webkitRelativePath || item.file.name
                });
            } else if (item instanceof File) {
                state.uploadQueue.push({
                    file: item,
                    relativePath: item.webkitRelativePath || item.name
                });
            }
        }
        renderUploadQueue();
    }

    function readEntryFiles(entry, prefix = '') {
        return new Promise((resolve) => {
            if (!entry) return resolve([]);
            if (entry.isFile) {
                entry.file(
                    (file) => resolve([{ file, relativePath: prefix ? `${prefix}/${file.name}` : file.name }]),
                    () => resolve([])
                );
            } else if (entry.isDirectory) {
                const reader = entry.createReader();
                const allEntries = [];
                const readBatch = () => {
                    reader.readEntries(async (batch) => {
                        if (!batch.length) {
                            const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
                            const nested = await Promise.all(allEntries.map((child) => readEntryFiles(child, nextPrefix)));
                            resolve(nested.flat());
                        } else {
                            allEntries.push(...batch);
                            readBatch();
                        }
                    }, () => resolve([]));
                };
                readBatch();
            } else {
                resolve([]);
            }
        });
    }

    async function extractDroppedEntries(dataTransfer) {
        if (!dataTransfer) return [];
        const items = Array.from(dataTransfer.items || []);
        const hasEntries = items.some((it) => typeof it.webkitGetAsEntry === 'function');
        if (hasEntries) {
            const results = await Promise.all(
                items.map((it) => {
                    const entry = it.webkitGetAsEntry();
                    return entry ? readEntryFiles(entry, '') : Promise.resolve([]);
                })
            );
            const flat = results.flat();
            if (flat.length) return flat;
        }
        return Array.from(dataTransfer.files || []).map((f) => ({
            file: f,
            relativePath: f.webkitRelativePath || f.name
        }));
    }

    function openUploadModal(initialEntries = []) {
        updateUploadTargetHeader();
        state.uploadQueue = [];
        els.fileInput.value = '';
        if (els.folderInput) els.folderInput.value = '';
        els.uploadProgress.style.display = 'none';
        els.progressFill.style.width = '0%';
        els.progressText.textContent = '0%';
        els.confirmUpload.disabled = false;
        if (initialEntries.length) {
            enqueueFiles(initialEntries);
        } else {
            renderUploadQueue();
        }
        els.uploadPanel.classList.add('active');
    }

    function renderUploadQueue() {
        if (!state.uploadQueue.length) {
            els.uploadQueue.style.display = 'none';
            els.uploadQueue.innerHTML = '';
            return;
        }
        els.uploadQueue.style.display = 'flex';
        els.uploadQueue.innerHTML = '';
        state.uploadQueue.forEach((entry, idx) => {
            const { targetDir } = getFileUploadTarget(entry);
            const displayRel = entry.relativePath || entry.file.name;
            const item = document.createElement('div');
            item.className = 'queue-item';
            item.id = `queue-item-${idx}`;
            item.innerHTML = `
                <div class="queue-row-top">
                    <i class="fas fa-file" style="color:var(--primary)"></i>
                    <span class="queue-name" title="${escapeHtml(displayRel)}">${escapeHtml(displayRel)}</span>
                    <span class="queue-dest" title="${escapeHtml(targetDir)}">${escapeHtml(targetDir)}</span>
                    <span class="queue-size">${formatFileSize(entry.file.size)}</span>
                    <span class="queue-status" id="queue-status-${idx}">${state.lang === 'zh-CN' ? '等待中' : 'Queued'}</span>
                    <button class="queue-remove" title="移除"><i class="fas fa-xmark"></i></button>
                </div>
                <div class="queue-item-bar"><div class="queue-item-fill" id="queue-fill-${idx}"></div></div>
            `;
            item.querySelector('.queue-remove').addEventListener('click', () => {
                if (state.uploading) return;
                state.uploadQueue.splice(idx, 1);
                renderUploadQueue();
            });
            els.uploadQueue.appendChild(item);
        });
    }

    let activeUploadXhr = null;
    let uploadAborted = false;

    function uploadSingleFile(entry, category, targetDir, skipScan, onProgress) {
        return new Promise((resolve, reject) => {
            const formData = new FormData();
            formData.append('file', entry.file);
            formData.append('relative_path', entry.relativePath || entry.file.name);
            const xhr = new XMLHttpRequest();
            activeUploadXhr = xhr;
            xhr.timeout = 180000;
            xhr.upload.onprogress = (e) => {
                if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
            };
            xhr.onload = () => {
                activeUploadXhr = null;
                if (xhr.status >= 200 && xhr.status < 300) {
                    resolve(JSON.parse(xhr.responseText || '{}'));
                } else {
                    try {
                        const err = JSON.parse(xhr.responseText);
                        reject(new Error(err.error || t('upload_fail')));
                    } catch {
                        reject(new Error(t('upload_fail')));
                    }
                }
            };
            xhr.onerror = () => { activeUploadXhr = null; reject(new Error('Network error')); };
            xhr.ontimeout = () => { activeUploadXhr = null; reject(new Error('Timeout')); };
            xhr.onabort = () => { activeUploadXhr = null; reject(new Error('Aborted')); };
            const url = `/api/upload?id=${encodeURIComponent(serialId)}&category=${encodeURIComponent(category)}&target_dir=${encodeURIComponent(targetDir)}&skip_scan=${skipScan ? '1' : '0'}`;
            xhr.open('POST', url);
            xhr.send(formData);
        });
    }

    async function startUploadQueue() {
        if (!state.uploadQueue.length || state.uploading) return;
        state.uploading = true;
        uploadAborted = false;
        els.confirmUpload.disabled = true;
        els.uploadProgress.style.display = 'flex';

        const total = state.uploadQueue.length;
        let uploadedCount = 0;
        let skippedCount = 0;
        let failedCount = 0;

        // 预先批量检查设备上已存在的文件，避免重复上传
        els.uploadStatusLabel.textContent = state.lang === 'zh-CN' ? '正在检查设备已有文件...' : 'Checking existing files on device...';
        const resolvedList = state.uploadQueue.map((entry) => {
            const { category, targetDir } = getFileUploadTarget(entry);
            const rel = (entry.relativePath || entry.file.name).replace(/^\/+/, '');
            return { entry, category, targetDir, remotePath: `${targetDir.replace(/\/+$/, '')}/${rel}` };
        });

        const existingSet = new Set();
        try {
            const resp = await fetch(`/api/check_exists?id=${encodeURIComponent(serialId)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ paths: resolvedList.map((r) => r.remotePath) })
            });
            if (resp.ok) {
                const data = await resp.json();
                (data.existing || []).forEach((p) => existingSet.add(p));
            }
        } catch (_) {}

        try {
            for (let i = 0; i < total; i++) {
                if (uploadAborted) break;
                const { entry, category, targetDir, remotePath } = resolvedList[i];
                const rowEl = document.getElementById(`queue-item-${i}`);
                const statusEl = document.getElementById(`queue-status-${i}`);
                const fillEl = document.getElementById(`queue-fill-${i}`);

                if (existingSet.has(remotePath)) {
                    skippedCount++;
                    if (rowEl) {
                        rowEl.classList.add('skipped');
                    }
                    if (statusEl) statusEl.textContent = state.lang === 'zh-CN' ? '已跳过' : 'Skipped';
                    const doneOverall = Math.round(((i + 1) / total) * 100);
                    els.progressFill.style.width = `${doneOverall}%`;
                    els.progressText.textContent = `${doneOverall}%`;
                    continue;
                }

                if (rowEl) {
                    rowEl.classList.add('uploading');
                    rowEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                }
                if (statusEl) statusEl.textContent = '0%';
                els.uploadStatusLabel.textContent = `(${i + 1}/${total}) ${entry.relativePath || entry.file.name}`;

                try {
                    const isLast = (i === total - 1);
                    const res = await uploadSingleFile(entry, category, targetDir, !isLast, (ratio) => {
                        const filePct = Math.round(ratio * 100);
                        if (fillEl) fillEl.style.width = `${filePct}%`;
                        if (statusEl) statusEl.textContent = filePct >= 100 ? (state.lang === 'zh-CN' ? '写入设备...' : 'Pushing...') : `${filePct}%`;
                        const overall = Math.round(((i + ratio * 0.9) / total) * 100);
                        els.progressFill.style.width = `${overall}%`;
                        els.progressText.textContent = `${overall}%`;
                    });
                    if (res && res.skipped) {
                        skippedCount++;
                        if (rowEl) { rowEl.classList.remove('uploading'); rowEl.classList.add('skipped'); }
                        if (statusEl) statusEl.textContent = state.lang === 'zh-CN' ? '已跳过' : 'Skipped';
                    } else {
                        uploadedCount++;
                        if (rowEl) { rowEl.classList.remove('uploading'); rowEl.classList.add('done'); }
                        if (statusEl) statusEl.textContent = '✓';
                    }
                } catch (fileErr) {
                    if (uploadAborted) break;
                    failedCount++;
                    if (rowEl) { rowEl.classList.remove('uploading'); rowEl.classList.add('error'); }
                    if (statusEl) {
                        statusEl.textContent = '✕';
                        statusEl.title = fileErr.message;
                    }
                }

                const doneOverall = Math.round(((i + 1) / total) * 100);
                els.progressFill.style.width = `${doneOverall}%`;
                els.progressText.textContent = `${doneOverall}%`;
            }

            if (uploadAborted) {
                showToast(state.lang === 'zh-CN' ? `已取消上传（成功 ${uploadedCount}，跳过 ${skippedCount}）` : `Cancelled (uploaded ${uploadedCount}, skipped ${skippedCount})`, 'info');
            } else if (failedCount > 0) {
                showToast(state.lang === 'zh-CN' ? `上传完成：成功 ${uploadedCount}，跳过 ${skippedCount}，失败 ${failedCount}` : `Done: ${uploadedCount} uploaded, ${skippedCount} skipped, ${failedCount} failed`, 'error');
            } else if (skippedCount > 0) {
                showToast(state.lang === 'zh-CN' ? `上传完成：新增 ${uploadedCount} 个，跳过已存在 ${skippedCount} 个` : `Done: ${uploadedCount} uploaded, ${skippedCount} skipped`, 'success');
                els.uploadPanel.classList.remove('active');
            } else {
                showToast(t('upload_success', uploadedCount), 'success');
                els.uploadPanel.classList.remove('active');
            }
            if (uploadedCount > 0) loadCurrentCategory();
        } finally {
            state.uploading = false;
            els.confirmUpload.disabled = false;
        }
    }

    // ================= 右键上下文菜单 =================

    function openContextMenu(e, file) {
        e.preventDefault();
        state.contextFile = file;
        const menu = els.contextMenu;
        menu.querySelector('[data-action="download"]').style.display = file.type === 'folder' ? 'none' : 'flex';
        menu.classList.add('active');

        const rect = menu.getBoundingClientRect();
        const x = Math.min(e.clientX, window.innerWidth - rect.width - 10);
        const y = Math.min(e.clientY, window.innerHeight - rect.height - 10);
        menu.style.left = `${x}px`;
        menu.style.top = `${y}px`;
    }

    function hideContextMenu() {
        els.contextMenu.classList.remove('active');
        state.contextFile = null;
    }

    // ================= 事件绑定 =================

    function bindEvents() {
        // 移动端侧边栏
        els.mobileMenuBtn.addEventListener('click', () => {
            els.sidebar.classList.toggle('open');
            els.sidebarOverlay.classList.toggle('active');
        });
        els.sidebarOverlay.addEventListener('click', () => {
            els.sidebar.classList.remove('open');
            els.sidebarOverlay.classList.remove('active');
        });

        // 截图点击刷新
        els.phoneThumb.addEventListener('click', () => {
            refreshPhoneThumb();
            showToast(state.lang === 'zh-CN' ? '正在刷新设备截图...' : 'Refreshing screenshot...', 'info');
        });

        // 分类切换
        document.querySelectorAll('.nav-item').forEach((btn) => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
                btn.classList.add('active');
                state.category = btn.dataset.category;
                state.search = '';
                els.searchInput.value = '';
                els.clearSearchBtn.style.display = 'none';

                const isFileManager = state.category === 'all';
                els.pathBarWrap.style.display = isFileManager ? 'flex' : 'none';
                els.categoryHeading.style.display = isFileManager ? 'none' : 'flex';
                els.newFolderBtn.style.display = isFileManager ? 'inline-flex' : 'none';

                if (isFileManager) {
                    const startDir = state.rootFolderLock ? (state.rootFolderLock.replace(/\/+$/, '') + '/') : '/sdcard/';
                    navigateToPath(startDir);
                } else {
                    loadCurrentCategory();
                }

                els.sidebar.classList.remove('open');
                els.sidebarOverlay.classList.remove('active');
            });
        });

        // 返回上级 & 快捷路径
        if (els.goUpBtn) {
            els.goUpBtn.addEventListener('click', () => {
                const lockRoot = state.rootFolderLock ? state.rootFolderLock.replace(/\/+$/, '') : '';
                const trimmed = state.currentPath.replace(/\/+$/, '');
                if (state.allowedFolders.length > 1) {
                    if (trimmed === '/sdcard' || trimmed === '') return;
                    if (state.allowedFolders.includes(trimmed)) {
                        navigateToPath('/sdcard/');
                        return;
                    }
                    const idx = trimmed.lastIndexOf('/');
                    const parent = idx > 0 ? trimmed.slice(0, idx + 1) : '/sdcard/';
                    navigateToPath(findAllowedRootFor(parent) ? parent : '/sdcard/');
                    return;
                }
                if (lockRoot && trimmed === lockRoot) return;
                const idx = trimmed.lastIndexOf('/');
                const parent = idx > 0 ? trimmed.slice(0, idx + 1) : (lockRoot ? lockRoot + '/' : '/sdcard/');
                navigateToPath(parent === '/' ? (lockRoot ? lockRoot + '/' : '/sdcard/') : parent);
            });
        }
        if (els.quickPaths) {
            els.quickPaths.querySelectorAll('.quick-path-chip').forEach((chip) => {
                chip.addEventListener('click', () => navigateToPath(chip.dataset.path));
            });
        }

        // 视图切换
        const setView = (v) => {
            state.view = v;
            localStorage.setItem('afm_view', v);
            els.gridBtn.classList.toggle('active', v === 'grid');
            els.listBtn.classList.toggle('active', v === 'list');
            els.gridView.classList.toggle('active', v === 'grid');
            els.listView.classList.toggle('active', v === 'list');
            renderFiles();
        };
        els.gridBtn.addEventListener('click', () => setView('grid'));
        els.listBtn.addEventListener('click', () => setView('list'));
        setView(state.view);

        // 排序
        els.sortField.addEventListener('change', () => {
            state.sortField = els.sortField.value;
            applyFilterAndSort();
        });
        els.sortOrderBtn.addEventListener('click', () => {
            state.sortDesc = !state.sortDesc;
            els.sortOrderIcon.className = state.sortDesc ? 'fas fa-arrow-down-wide-short' : 'fas fa-arrow-up-short-wide';
            applyFilterAndSort();
        });

        // 搜索（防抖 250ms 触发服务端分页搜索）
        let searchTimer = null;
        els.searchInput.addEventListener('input', () => {
            state.search = els.searchInput.value;
            els.clearSearchBtn.style.display = state.search ? 'block' : 'none';
            if (searchTimer) clearTimeout(searchTimer);
            searchTimer = setTimeout(() => loadCurrentCategory(false, false), 250);
        });
        els.clearSearchBtn.addEventListener('click', () => {
            state.search = '';
            els.searchInput.value = '';
            els.clearSearchBtn.style.display = 'none';
            loadCurrentCategory(false, false);
        });

        // 多选模式 & 批量操作
        els.selectModeBtn.addEventListener('click', () => {
            state.selectMode = !state.selectMode;
            if (!state.selectMode) state.selectedPaths.clear();
            updateBatchBar();
            renderFiles();
        });
        els.exitSelectBtn.addEventListener('click', () => {
            state.selectMode = false;
            state.selectedPaths.clear();
            updateBatchBar();
            renderFiles();
        });
        els.selectAllCheckbox.addEventListener('change', () => {
            const pageFiles = getCurrentPageFiles();
            if (els.selectAllCheckbox.checked) {
                pageFiles.forEach((f) => state.selectedPaths.add(f.data));
            } else {
                pageFiles.forEach((f) => state.selectedPaths.delete(f.data));
            }
            updateBatchBar();
            renderFiles();
        });
        if (els.selectAllPagesBtn) {
            els.selectAllPagesBtn.addEventListener('click', async () => {
                const allSelected = state.totalItems > 0 && state.selectedPaths.size >= state.totalItems;
                if (allSelected) {
                    state.selectedPaths.clear();
                    updateBatchBar();
                    renderFiles();
                    return;
                }
                if (state.totalItems <= state.filteredFiles.length) {
                    state.filteredFiles.forEach((f) => state.selectedPaths.add(f.data));
                    updateBatchBar();
                    renderFiles();
                    return;
                }
                try {
                    const resp = await fetch(buildCategoryUrl({ page: 1, pageSize: Math.max(state.totalItems, 100000), refresh: false }));
                    const data = await resp.json();
                    const allItems = Array.isArray(data.items) ? data.items : (Array.isArray(data) ? data : []);
                    allItems.forEach((it) => { if (it._data) state.selectedPaths.add(it._data); });
                } catch (_) {
                    state.filteredFiles.forEach((f) => state.selectedPaths.add(f.data));
                }
                updateBatchBar();
                renderFiles();
            });
        }
        els.batchDeleteBtn.addEventListener('click', batchDelete);
        els.batchDownloadBtn.addEventListener('click', batchDownload);
        if (els.batchMoveBtn) els.batchMoveBtn.addEventListener('click', () => promptCopyMove(Array.from(state.selectedPaths), 'move'));
        if (els.batchCopyBtn) els.batchCopyBtn.addEventListener('click', () => promptCopyMove(Array.from(state.selectedPaths), 'copy'));

        // 列表表头点击排序 & 每页条数
        if (els.listTableHeader) {
            els.listTableHeader.querySelectorAll('button[data-sort]').forEach((colBtn) => {
                colBtn.addEventListener('click', () => {
                    const f = colBtn.dataset.sort;
                    if (state.sortField === f) state.sortDesc = !state.sortDesc;
                    else { state.sortField = f; state.sortDesc = true; }
                    els.sortField.value = state.sortField;
                    els.sortOrderIcon.className = state.sortDesc ? 'fas fa-arrow-down-wide-short' : 'fas fa-arrow-up-short-wide';
                    applyFilterAndSort();
                });
            });
        }
        if (els.pageSizeSelect) {
            els.pageSizeSelect.value = String(state.itemsPerPage);
            els.pageSizeSelect.addEventListener('change', () => {
                state.itemsPerPage = parseInt(els.pageSizeSelect.value, 10) || 36;
                localStorage.setItem('afm_page_size', String(state.itemsPerPage));
                loadCurrentCategory(false, false);
            });
        }

        // 刷新 / 新建文件夹 / 导出目录
        els.refreshFilesBtn.addEventListener('click', () => loadCurrentCategory(true));
        els.newFolderBtn.addEventListener('click', promptNewFolder);
        els.exportSettingsBtn.addEventListener('click', promptExportDir);

        // 主题与语言
        els.themeToggle.addEventListener('click', () => {
            state.theme = state.theme === 'dark' ? 'light' : 'dark';
            applyTheme();
        });
        if (els.langSelect) {
            els.langSelect.addEventListener('change', (e) => {
                state.lang = e.target.value;
                applyLanguage();
            });
        }

        // 预览弹窗控制（支持左右按钮与移动端左右滑动切换）
        els.closePreview.addEventListener('click', closePreviewDrawer);
        els.drawerBackdrop.addEventListener('click', closePreviewDrawer);
        els.prevFileBtn.addEventListener('click', () => navigatePreview(-1));
        els.nextFileBtn.addEventListener('click', () => navigatePreview(1));

        let touchStartX = 0;
        let touchStartY = 0;
        els.previewContainer.addEventListener('touchstart', (e) => {
            if (e.touches && e.touches.length === 1) {
                touchStartX = e.touches[0].clientX;
                touchStartY = e.touches[0].clientY;
            }
        }, { passive: true });
        els.previewContainer.addEventListener('touchend', (e) => {
            if (!e.changedTouches || !e.changedTouches.length) return;
            const dx = e.changedTouches[0].clientX - touchStartX;
            const dy = e.changedTouches[0].clientY - touchStartY;
            if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                navigatePreview(dx < 0 ? 1 : -1);
            }
        }, { passive: true });

        // 灯箱控制
        els.lightboxClose.addEventListener('click', closeLightbox);
        if (els.lightboxZoomIn) els.lightboxZoomIn.addEventListener('click', () => {
            state.lightboxZoom = Math.min(4, +(state.lightboxZoom + 0.35).toFixed(2));
            applyLightboxTransform();
        });
        if (els.lightboxZoomOut) els.lightboxZoomOut.addEventListener('click', () => {
            state.lightboxZoom = Math.max(0.5, +(state.lightboxZoom - 0.35).toFixed(2));
            applyLightboxTransform();
        });
        if (els.lightboxRotate) els.lightboxRotate.addEventListener('click', () => {
            state.lightboxRotate = (state.lightboxRotate + 90) % 360;
            applyLightboxTransform();
        });
        els.lightboxPrev.addEventListener('click', () => {
            state.lightboxIndex = (state.lightboxIndex - 1 + state.lightboxFiles.length) % state.lightboxFiles.length;
            renderLightbox();
        });
        els.lightboxNext.addEventListener('click', () => {
            state.lightboxIndex = (state.lightboxIndex + 1) % state.lightboxFiles.length;
            renderLightbox();
        });

        // 上传模态框 & 拖拽
        els.uploadBtn.addEventListener('click', () => openUploadModal());
        els.closeUpload.addEventListener('click', () => { if (!state.uploading) els.uploadPanel.classList.remove('active'); });
        els.cancelUpload.addEventListener('click', () => {
            if (state.uploading) {
                uploadAborted = true;
                if (activeUploadXhr) activeUploadXhr.abort();
            } else {
                els.uploadPanel.classList.remove('active');
            }
        });
        els.uploadArea.addEventListener('click', (e) => {
            if (e.target.closest('button')) return;
            els.fileInput.click();
        });
        if (els.selectFilesBtn) {
            els.selectFilesBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                els.fileInput.click();
            });
        }
        if (els.selectFolderBtn && els.folderInput) {
            els.selectFolderBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                if (typeof window.showDirectoryPicker === 'function') {
                    try {
                        const dirHandle = await window.showDirectoryPicker();
                        const collected = [];
                        async function walkDir(handle, prefix) {
                            for await (const [name, entry] of handle.entries()) {
                                const rel = `${prefix}/${name}`;
                                if (entry.kind === 'file') {
                                    const file = await entry.getFile();
                                    collected.push({ file, relativePath: rel });
                                } else if (entry.kind === 'directory') {
                                    await walkDir(entry, rel);
                                }
                            }
                        }
                        await walkDir(dirHandle, dirHandle.name);
                        if (collected.length) enqueueFiles(collected);
                        return;
                    } catch (err) {
                        if (err && err.name === 'AbortError') return;
                    }
                }
                els.folderInput.click();
            });
        }
        els.fileInput.addEventListener('change', (e) => {
            enqueueFiles(Array.from(e.target.files));
            els.fileInput.value = '';
        });
        if (els.folderInput) {
            els.folderInput.addEventListener('change', (e) => {
                enqueueFiles(Array.from(e.target.files));
                els.folderInput.value = '';
            });
        }
        els.confirmUpload.addEventListener('click', startUploadQueue);

        ['dragenter', 'dragover'].forEach((evt) => {
            els.uploadArea.addEventListener(evt, (e) => {
                e.preventDefault();
                els.uploadArea.classList.add('dragover');
            });
        });
        ['dragleave', 'drop'].forEach((evt) => {
            els.uploadArea.addEventListener(evt, (e) => {
                e.preventDefault();
                els.uploadArea.classList.remove('dragover');
            });
        });
        els.uploadArea.addEventListener('drop', async (e) => {
            const entries = await extractDroppedEntries(e.dataTransfer);
            if (entries.length) enqueueFiles(entries);
        });

        // 全局拖拽到页面上传
        let dragDepth = 0;
        window.addEventListener('dragenter', (e) => {
            if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
                dragDepth++;
                if (!els.uploadPanel.classList.contains('active')) {
                    els.globalDropOverlay.classList.add('active');
                }
            }
        });
        window.addEventListener('dragover', (e) => e.preventDefault());
        window.addEventListener('dragleave', () => {
            dragDepth = Math.max(0, dragDepth - 1);
            if (dragDepth === 0) els.globalDropOverlay.classList.remove('active');
        });
        window.addEventListener('drop', async (e) => {
            e.preventDefault();
            dragDepth = 0;
            els.globalDropOverlay.classList.remove('active');
            if (!els.uploadPanel.classList.contains('active')) {
                const entries = await extractDroppedEntries(e.dataTransfer);
                if (entries.length) openUploadModal(entries);
            }
        });

        // 右键菜单点击
        els.contextMenu.addEventListener('click', (e) => {
            const btn = e.target.closest('.ctx-item');
            if (!btn || !state.contextFile) return;
            const file = state.contextFile;
            const action = btn.dataset.action;
            hideContextMenu();
            if (action === 'preview') {
                if (file.type === 'folder') navigateToPath(file.data);
                else openPreview(file);
            } else if (action === 'download') {
                downloadFile(file);
            } else if (action === 'rename') {
                promptRename(file);
            } else if (action === 'move') {
                promptCopyMove([file.data], 'move');
            } else if (action === 'copy') {
                promptCopyMove([file.data], 'copy');
            } else if (action === 'copy_path') {
                copyToClipboard(file.data);
            } else if (action === 'delete') {
                promptDelete(file);
            }
        });
        document.addEventListener('click', hideContextMenu);

        // 键盘快捷键
        document.addEventListener('keydown', (e) => {
            const tag = (e.target && e.target.tagName) || '';
            const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
            if (e.key === 'Escape') {
                if (els.lightbox.classList.contains('active')) closeLightbox();
                else if (els.previewContainer.classList.contains('active')) closePreviewDrawer();
                else if (els.uploadPanel.classList.contains('active') && !state.uploading) els.uploadPanel.classList.remove('active');
                hideContextMenu();
            } else if (e.key === '/' && !isTyping) {
                e.preventDefault();
                els.searchInput.focus();
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !isTyping) {
                e.preventDefault();
                state.selectMode = true;
                state.filteredFiles.forEach((f) => state.selectedPaths.add(f.data));
                updateBatchBar();
                renderFiles();
            } else if (e.key === 'Delete' && !isTyping && state.selectedPaths.size > 0) {
                e.preventDefault();
                batchDelete();
            } else if (e.key === 'F2' && !isTyping && state.previewFile) {
                e.preventDefault();
                promptRename(state.previewFile);
            } else if (e.key === 'ArrowLeft') {
                if (els.lightbox.classList.contains('active')) els.lightboxPrev.click();
                else if (els.previewContainer.classList.contains('active')) navigatePreview(-1);
            } else if (e.key === 'ArrowRight') {
                if (els.lightbox.classList.contains('active')) els.lightboxNext.click();
                else if (els.previewContainer.classList.contains('active')) navigatePreview(1);
            }
        });
    }

    // ================= 初始化 =================

    async function checkConnectionHeartbeat() {
        if (!serialId || !els.disconnectBanner) return;
        try {
            const resp = await fetch('/api/get_device');
            const data = await resp.json();
            const online = (data.devices || []).includes(serialId);
            els.disconnectBanner.style.display = online ? 'none' : 'flex';
        } catch (_) {}
    }

    async function loadAccessScope() {
        try {
            const resp = await fetch('/api/auth/status');
            if (!resp.ok) return;
            const data = await resp.json();
            if (!data || !data.authorized || !data.scope) return;

            const scope = data.scope;
            state.accessScope = scope;

            if (els.quickPaths) {
                const pcChip = els.quickPaths.querySelector('.quick-path-chip[data-path="/sdcard/PC/"]');
                if (pcChip) {
                    pcChip.dataset.path = '/sdcard/Uploads/';
                    pcChip.innerHTML = '<i class="fas fa-cloud-arrow-up"></i> Uploads';
                }
            }

            if (scope.mode === 'categories' && Array.isArray(scope.categories) && scope.categories.length > 0) {
                const allowedSet = new Set(scope.categories);
                els.navItems.forEach((item) => {
                    const cat = item.dataset.category;
                    if (!allowedSet.has(cat)) {
                        item.style.display = 'none';
                    }
                });
                if (!allowedSet.has(state.category)) {
                    const firstAllowed = scope.categories[0];
                    state.category = firstAllowed;
                    els.navItems.forEach((item) => {
                        item.classList.toggle('active', item.dataset.category === firstAllowed);
                    });
                }
            } else if (scope.mode === 'folder') {
                const rawFolders = Array.isArray(scope.folders) && scope.folders.length > 0
                    ? scope.folders
                    : (scope.folder ? [scope.folder] : []);
                const cleaned = rawFolders.map((f) => f.replace(/\/+$/, '')).filter(Boolean);
                if (cleaned.length === 0) return;

                state.allowedFolders = cleaned;
                if (cleaned.length === 1) {
                    state.rootFolderLock = cleaned[0];
                    state.currentPath = state.rootFolderLock + '/';
                } else {
                    state.rootFolderLock = '';
                    state.currentPath = '/sdcard/';
                }
                if (els.quickPaths) els.quickPaths.style.display = 'none';

                // 默认直接进入文件管理视图浏览授权文件夹
                state.category = 'all';
                els.navItems.forEach((item) => {
                    item.classList.toggle('active', item.dataset.category === 'all');
                });
                els.pathBarWrap.style.display = 'flex';
                els.categoryHeading.style.display = 'none';
                els.newFolderBtn.style.display = 'inline-flex';
                renderPathBar();
                if (els.goUpBtn) els.goUpBtn.disabled = true;
            }
        } catch (_) {}
    }

    async function init() {
        applyTheme();
        applyLanguage();
        bindEvents();
        fetchStorageDir();
        await loadAccessScope();
        const ok = await fetchDeviceInfo();
        if (ok) {
            loadCurrentCategory();
            setInterval(checkConnectionHeartbeat, 6000);
        }
    }

    document.addEventListener('DOMContentLoaded', init);
})();
