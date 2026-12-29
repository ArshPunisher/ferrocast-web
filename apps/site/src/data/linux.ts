// Streaming software on Linux. Streamlabs facts were checked on 5 December 2026: its download
// page (streamlabs.com/desktop-app) is for PC and Mac, its system requirements list Windows and
// macOS, and the README of github.com/streamlabs/desktop says it supports only macOS and
// 64-bit Windows. Ferrocast facts: the files in the v4.1.1 GitHub release (AppImage, .deb and
// .rpm, all x86_64), the Linux capture code in the engine (X11 screens, Wayland's screen picker, Video4Linux cameras,
// PulseAudio or PipeWire sound, a v4l2loopback virtual camera) and the package metadata.

import type { DocPage } from '../lib/doc'

export const LINUX_CHECKED = 'Checked on 5 December 2026'

export const LINUX: DocPage = {
  h1: 'Free live streaming software for Linux.',
  lede: 'Streamlabs Desktop has no Linux app. Ferrocast does: free, open source, with its own engine, so you can stream without OBS.',
  checked: `${LINUX_CHECKED}. Streamlabs facts come from streamlabs.com and its GitHub page.`,
  sections: [
    {
      id: 'streamlabs',
      title: 'Streamlabs has no Linux app',
      paras: [
        'Streamlabs Desktop is built for Windows and macOS. Its download page is for PC and Mac, its system requirements list only Windows and macOS, and the README of its open source repository lists macOS and 64-bit Windows and does not mention Linux. Its web dashboard runs in a browser, but the streaming app does not run on Linux.',
        'If you stream from Linux, that leaves OBS Studio, which supports Linux, and Ferrocast.',
      ],
    },
    {
      id: 'ferrocast-linux',
      title: 'Ferrocast runs on Linux',
      paras: [
        'Ferrocast is free and open source (GPL-3.0). Each stable release ships three Linux files, all for 64-bit x86 (x86_64 or amd64):',
      ],
      bullets: [
        '**AppImage.** Make it executable and run it: `chmod +x Ferrocast_<version>_amd64.AppImage`, then `./Ferrocast_<version>_amd64.AppImage`.',
        '**.deb** for Debian and Ubuntu: `sudo apt install ./Ferrocast_<version>_amd64.deb`.',
        '**.rpm** for Fedora and similar: `sudo dnf install ./Ferrocast-<version>-1.x86_64.rpm`. On openSUSE use `zypper install`.',
      ],
      after: [
        'Or install from a terminal, with an apps menu entry: `curl -fsSL https://raw.githubusercontent.com/ArshPunisher/ferrocast/main/packaging/linux/install.sh | sh`. To remove it, end the line with `sh -s -- --uninstall` instead of `sh`.',
        'Get the files from the [download page](/download/). Its release notes name Ubuntu 22.04 and Debian 12, and say it starts without a system tray. There is no Flatpak or Snap in the release files.',
      ],
    },
    {
      id: 'comparison',
      title: 'On Linux, side by side',
      table: {
        caption: 'Streamlabs Desktop and Ferrocast on Linux, checked 5 December 2026',
        head: ['Feature', 'Streamlabs Desktop', 'Ferrocast'],
        rows: [
          ['Desktop app for Linux', 'No. Windows and macOS only.', 'Yes. AppImage, .deb and .rpm.'],
          [
            'Price',
            'Free tier. Ultra is paid.',
            'Free. Pro is optional and adds only cloud extras.',
          ],
          [
            'Open source',
            'Streamlabs Desktop is GPL-3.0. Widgets, Cloudbot and tips are not.',
            'The whole app, GPL-3.0.',
          ],
          [
            'Several platforms at once',
            'With Ultra, from their servers. The free plan sends one wide and one upright stream.',
            'Free, from your PC. Twitch, YouTube, Kick, Facebook and up to 8 servers of your own.',
          ],
          [
            'Alerts, chat and bot',
            'Cloud widgets and Cloudbot, in their cloud.',
            'Built in and running on your PC.',
          ],
        ],
      },
    },
    {
      id: 'what-works',
      title: 'What works on Linux',
      bullets: [
        'The Studio: scenes, sources, filters and Studio Mode.',
        'Screen capture. On X11 you pick a display. On Wayland your desktop’s own picker lets you share a screen or a window. Cameras through Video4Linux, and your mic and desktop sound through PulseAudio (or PipeWire’s PulseAudio service).',
        'Video files, multistream, wide and upright output together, alerts, merged chat, the bot and moderation.',
        'A virtual camera, through v4l2loopback, a kernel module that Linux does not ship by default. Install it first: `sudo apt install v4l2loopback-dkms` on Debian and Ubuntu, or `sudo dnf install akmod-v4l2loopback` on Fedora after you enable RPM Fusion free (the plain `v4l2loopback` name is not in Fedora). Other systems: see the [v4l2loopback README](https://github.com/v4l2loopback/v4l2loopback). With Secure Boot on, the module may also need signing. Then turn it on once with `sudo modprobe v4l2loopback exclusive_caps=1 card_label="Ferrocast Camera"`.',
        'Sign-in tokens kept in your system keyring, never in exports or logs.',
      ],
      after: [
        'The `.deb` recommends `pulseaudio-utils` and `x11-xserver-utils`, and the `.rpm` recommends `pulseaudio-utils` and `xrandr`.',
      ],
    },
    {
      id: 'limits',
      title: 'What does not work yet',
      paras: [
        'Linux is the youngest of the three systems, and we would rather tell you the limits now:',
      ],
      bullets: [
        '**An extra plugin on Wayland.** Screen sharing needs GStreamer’s PipeWire plugin: install `gstreamer1.0-tools` and `gstreamer1.0-pipewire` on Debian and Ubuntu, or `gstreamer1` and `pipewire-gstreamer` on Fedora.',
        '**One window on X11.** On X11, Ferrocast captures a whole display. Sharing a single window needs Wayland.',
        '**x86_64 only.** The release files are for 64-bit x86. There is no ARM build in them.',
      ],
    },
  ],
  faq: [
    {
      q: 'Is there a Linux version of Streamlabs?',
      a: 'No. Streamlabs Desktop supports Windows and macOS. Its web dashboard runs in a browser on Linux, but the desktop streaming app does not.',
    },
    {
      q: 'Does Ferrocast need OBS on Linux?',
      a: 'No. Ferrocast has its own engine and Studio. It can still add its overlay to OBS as a browser source if you use both.',
    },
    {
      q: 'Which Linux package should I pick?',
      a: 'Use the .deb on Debian and Ubuntu, the .rpm on Fedora and similar, and the AppImage if you want one file that runs anywhere.',
    },
    {
      q: 'Does it work on Wayland?',
      a: 'Yes. When you add a screen or window, your desktop asks which one to share. It needs GStreamer’s PipeWire plugin. Cameras and sound work the same as on X11.',
    },
  ],
  related: [
    { href: '/download/', label: 'Download Ferrocast', text: 'AppImage, .deb and .rpm for Linux.' },
    { href: '/vs-obs/', label: 'Ferrocast vs OBS Studio', text: 'An honest comparison.' },
    { href: '/vs-streamlabs/', label: 'Ferrocast vs Streamlabs', text: 'Features side by side.' },
    {
      href: '/guides/multistream-twitch-youtube-kick/',
      label: 'Stream to three platforms at once',
      text: 'A step by step guide.',
    },
  ],
  cta: {
    title: 'Stream from Linux.',
    text: 'Free and open source. Pick the package that fits your system.',
    secondary: { href: '/docs/getting-started/', label: 'Getting started' },
  },
}
