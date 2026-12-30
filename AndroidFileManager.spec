# -*- mode: python ; coding: utf-8 -*-
import os
import sys

block_cipher = None

hiddenimports = [
    'flask',
    'werkzeug',
    'werkzeug.serving',
    'jinja2',
    'pystray',
    'PIL',
    'PIL.Image',
    'PIL.ImageDraw',
    'install_tools',
    'main',
]

if sys.platform == 'win32':
    hiddenimports += ['pystray._win32']
elif sys.platform.startswith('linux'):
    hiddenimports += ['pystray._xorg', 'pystray._appindicator', 'pystray._gtk']
elif sys.platform == 'darwin':
    hiddenimports += ['pystray._darwin']

icon_file = os.path.join('assets', 'icon.ico') if sys.platform == 'win32' else os.path.join('assets', 'icon.png')
if not os.path.exists(icon_file):
    icon_file = None

a = Analysis(
    ['tray_app.py'],
    pathex=['.'],
    binaries=[],
    datas=[
        ('templates', 'templates'),
        ('static', 'static'),
        ('assets', 'assets'),
    ],
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['tkinter', 'matplotlib', 'numpy', 'scipy', 'pandas'],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='AndroidFileManager',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=icon_file,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name='AndroidFileManager',
)
