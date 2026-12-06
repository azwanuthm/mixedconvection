# Studio Olakan Campuran (Mixed Convection Studio)

WebApp P&P interaktif bagi topik **Pemindahan Haba Olakan Campuran (*Mixed Convection Heat Transfer*)** peringkat sarjana muda, seragam dengan tema & seni bina *Natural Convection Studio*, sedia untuk hos di **Vercel** dan sematan (*Embed URL*) di **Google Sites**.

## Ciri Utama
- **3 Geometri Utama:** Plat Menegak (*Assisting* & *Opposing*), Silinder Mendatar (*Transverse Cross-Flow*), dan Sfera (*Transverse Cross-Flow*).
- **3 Bendalir:** Udara, Air, dan Minyak Enjin dengan penilaian sifat termofizikal automatik pada suhu filem $T_f$.
- **Visualisasi Canvas 2D Realistik:** Latar cerah dinamik mengikut $T_\infty$, warna objek beransur mengikut $T_s$, ekor halaju zarah dengan sekatan pepejal, kesan **aliran balik (*flow reversal*)** pada mod *Opposing*, lencongan kepulan (*plume deflection*) pada silinder/sfera, dan **Prob Pengukur Maya**.
- **Graf Adaptif:** Profil halaju gabungan $u(y)$ membandingkan *Paksaan Tulen* vs *Campuran* (*overshoot* / *reversal*), graf perbandingan komponen $Nu_F$ vs $Nu_N$ vs $Nu_{mixed}$, serta profil suhu $T(y)/T(r)$.
- **Mod Uji Pemahaman (*Quiz Mode*):** Menyembunyikan keputusan & jalan kerja bagi tujuan latihan pengiraan manual pelajar.
- **4 Tab P&P:** Simulasi & Visualisasi, Pengiraan Langkah demi Langkah, Bandingkan Mod & Konteks P&P, dan Nota Teori.

## Cara Deploy ke Vercel & Semat di Google Sites
1. Muat naik (*push*) folder ini ke repositori GitHub.
2. Import repositori di [Vercel](https://vercel.com) (Vite akan dikesan secara automatik).
3. Di Google Sites: **Insert -> Embed -> By URL**, tampal pautan Vercel, dan pilih **Whole page**.
