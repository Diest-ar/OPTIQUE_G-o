
        // ============================================================
        //  MOTEUR PHYSIQUE ET GRAPHIQUE DES 7 MANIPULATIONS D'OPTIQUE
        // ============================================================

        // ---------- Utilitaires génériques ----------
        function deg2rad(d) { return d * Math.PI / 180; }
        function rad2deg(r) { return r * 180 / Math.PI; }
        function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
        function normaliserVecteur(v) {
            const len = Math.hypot(v.x, v.y) || 1;
            return { x: v.x / len, y: v.y / len };
        }
        function roter90(v) { return { x: -v.y, y: v.x }; }
        function produitScalaire(a, b) { return a.x * b.x + a.y * b.y; }

        // Renvoie la normale unitaire d'une face (p1->p2), orientée vers l'extérieur
        // par rapport à un point intérieur de référence (centroid).
        function normaleExterieure(p1, p2, interieur) {
            const dir = normaliserVecteur({ x: p2.x - p1.x, y: p2.y - p1.y });
            let n = roter90(dir);
            const milieu = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
            const versInterieur = { x: interieur.x - milieu.x, y: interieur.y - milieu.y };
            if (produitScalaire(n, versInterieur) > 0) n = { x: -n.x, y: -n.y };
            return n;
        }

        // Réfraction vectorielle (loi de Snell-Descartes en formulation vectorielle).
        // incident : vecteur unitaire de propagation (avant la surface)
        // normale  : vecteur unitaire normal, orienté du côté du milieu n1 (là d'où vient le rayon)
        function refracterVecteur(incident, normale, n1, n2) {
            const r = n1 / n2;
            const cosI = -produitScalaire(incident, normale);
            const sin2T = r * r * (1 - cosI * cosI);
            if (sin2T > 1) return { tir: true };
            const cosT = Math.sqrt(1 - sin2T);
            const dir = {
                x: r * incident.x + (r * cosI - cosT) * normale.x,
                y: r * incident.y + (r * cosI - cosT) * normale.y
            };
            return { tir: false, dir: normaliserVecteur(dir) };
        }

        // Intersection d'une demi-droite (origine + t*dir, t>=0) avec un segment [p1,p2]
        function intersectionRayonSegment(origine, dir, p1, p2) {
            const d2x = p2.x - p1.x, d2y = p2.y - p1.y;
            const denom = dir.x * d2y - dir.y * d2x;
            if (Math.abs(denom) < 1e-9) return null;
            const dx = p1.x - origine.x, dy = p1.y - origine.y;
            const t = (dx * d2y - dy * d2x) / denom;
            const s = (dx * dir.y - dy * dir.x) / denom;
            if (t < 0 || s < 0 || s > 1) return null;
            return { x: origine.x + t * dir.x, y: origine.y + t * dir.y, t, s };
        }

        // Dessine une flèche pleine de (x1,y1) vers (x2,y2)
        function dessinerFleche(ctx, x1, y1, x2, y2, couleur, epaisseur, pointille) {
            ctx.save();
            ctx.strokeStyle = couleur;
            ctx.fillStyle = couleur;
            ctx.lineWidth = epaisseur || 2.5;
            if (pointille) ctx.setLineDash([6, 5]); else ctx.setLineDash([]);
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
            ctx.setLineDash([]);
            const angle = Math.atan2(y2 - y1, x2 - x1);
            const l = 10;
            ctx.beginPath();
            ctx.moveTo(x2, y2);
            ctx.lineTo(x2 - l * Math.cos(angle - Math.PI / 6), y2 - l * Math.sin(angle - Math.PI / 6));
            ctx.lineTo(x2 - l * Math.cos(angle + Math.PI / 6), y2 - l * Math.sin(angle + Math.PI / 6));
            ctx.closePath(); ctx.fill();
            ctx.restore();
        }

        // Dessine juste un segment (sans tête de flèche)
        function dessinerSegment(ctx, x1, y1, x2, y2, couleur, epaisseur, pointille) {
            ctx.save();
            ctx.strokeStyle = couleur;
            ctx.lineWidth = epaisseur || 2;
            if (pointille) ctx.setLineDash([6, 5]); else ctx.setLineDash([]);
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
        }

        function dessinerAxeOptique(ctx, y, xDebut, xFin) {
            ctx.save();
            ctx.strokeStyle = '#95a5a6';
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(xDebut, y); ctx.lineTo(xFin, y); ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
        }

        function dessinerPoignee(ctx, x, y, couleur) {
            ctx.save();
            ctx.fillStyle = couleur || '#c0392b';
            ctx.beginPath(); ctx.arc(x, y, 9, 0, 2 * Math.PI); ctx.fill();
            ctx.strokeStyle = 'white'; ctx.lineWidth = 2; ctx.stroke();
            ctx.restore();
        }

        // Prépare un canvas en résolution interne fixe et renvoie son contexte
        function preparerCanvas(id, largeur, hauteur) {
            const canvas = document.getElementById(id);
            canvas.width = largeur;
            canvas.height = hauteur;
            return { canvas: canvas, ctx: canvas.getContext('2d') };
        }

        // Convertit la position de la souris/du doigt en coordonnées internes du canvas
        function positionCanvas(canvas, evt) {
            const rect = canvas.getBoundingClientRect();
            const scaleX = canvas.width / rect.width;
            const scaleY = canvas.height / rect.height;
            return { x: (evt.clientX - rect.left) * scaleX, y: (evt.clientY - rect.top) * scaleY };
        }

        // Attache un comportement de glisser-déposer générique à un point sur un canvas.
        // getPoint()/setPoint(p) permettent au module d'utiliser sa propre logique de contrainte.
        function rendrePoignéeDéplaçable(canvas, getPoint, setPoint, rayonAccroche, onChange) {
            let dragging = false;
            function down(evt) {
                const p = positionCanvas(canvas, evt);
                const pt = getPoint();
                if (Math.hypot(p.x - pt.x, p.y - pt.y) < (rayonAccroche || 22)) dragging = true;
            }
            function move(evt) {
                if (!dragging) return;
                const p = positionCanvas(canvas, evt);
                setPoint(p);
                onChange();
            }
            function up() { dragging = false; }
            canvas.addEventListener('mousedown', down);
            window.addEventListener('mousemove', move);
            window.addEventListener('mouseup', up);
            canvas.addEventListener('touchstart', e => { down(e.touches[0]); }, { passive: true });
            window.addEventListener('touchmove', e => { if (dragging) { move(e.touches[0]); e.preventDefault(); } }, { passive: false });
            window.addEventListener('touchend', up);
        }

        const LARGEUR = 900, HAUTEUR = 450, AXE_Y = 225;

        // ============================================================
        // 1. RÉFLEXION
        // ============================================================
        const simReflexion = {
            S: { x: 260, y: 140 },
            P: { x: 450, y: 320 },
            init() {
                const p = preparerCanvas('canvas-reflexion', LARGEUR, HAUTEUR);
                this.canvas = p.canvas; this.ctx = p.ctx;
                rendrePoignéeDéplaçable(this.canvas,
                    () => this.S,
                    (pt) => { this.S.x = clamp(pt.x, 180, 720); this.S.y = clamp(pt.y, 100, 300); },
                    22, () => this.dessiner());
                this.dessiner();
            },
            dessiner() {
                const ctx = this.ctx, P = this.P, S = this.S;
                ctx.clearRect(0, 0, LARGEUR, HAUTEUR);

                // miroir
                ctx.strokeStyle = '#1c2833'; ctx.lineWidth = 6;
                ctx.beginPath(); ctx.moveTo(150, 320); ctx.lineTo(750, 320); ctx.stroke();
                ctx.strokeStyle = '#7f8c8d'; ctx.lineWidth = 1;
                for (let x = 155; x <= 745; x += 16) {
                    ctx.beginPath(); ctx.moveTo(x, 320); ctx.lineTo(x - 9, 336); ctx.stroke();
                }

                // normale
                dessinerSegment(ctx, 450, 110, 450, 320, '#95a5a6', 1.4, true);
                ctx.fillStyle = '#7f8c8d'; ctx.font = '13px sans-serif';
                ctx.fillText('Normale', 458, 118);

                const R = { x: 2 * P.x - S.x, y: S.y };
                dessinerFleche(ctx, S.x, S.y, P.x, P.y, '#f39c12', 3);
                dessinerFleche(ctx, P.x, P.y, R.x, R.y, '#e74c3c', 3);

                ctx.fillStyle = '#1c2833';
                ctx.beginPath(); ctx.arc(P.x, P.y, 4, 0, 7); ctx.fill();
                dessinerPoignee(ctx, S.x, S.y);

                const dx = P.x - S.x, dy = P.y - S.y;
                const angle = rad2deg(Math.atan2(Math.abs(dx), dy));

                ctx.fillStyle = '#1c2833'; ctx.font = 'bold 14px sans-serif';
                ctx.fillText('i = ' + angle.toFixed(1) + '°', S.x < 450 ? 460 : 380, 300);
                ctx.fillText('r = ' + angle.toFixed(1) + '°', R.x > 450 ? 380 : 460, 300);
                ctx.fillStyle = '#f39c12'; ctx.font = '13px sans-serif';
                ctx.fillText('rayon incident', Math.min(S.x, 780) - 10, S.y - 12);
                ctx.fillStyle = '#e74c3c';
                ctx.fillText('rayon réfléchi', R.x - 10, R.y - 12);

                document.getElementById('resultats-reflexion').innerHTML =
                    `<strong>Angle d'incidence :</strong> i = ${angle.toFixed(1)}°&nbsp;&nbsp;|&nbsp;&nbsp;` +
                    `<strong>Angle de réflexion :</strong> r = ${angle.toFixed(1)}°<br>` +
                    `La loi de la réflexion (i = r) est vérifiée quelle que soit la position du point rouge.`;
            }
        };

        // ============================================================
        // 2. RÉFRACTION
        // ============================================================
        const simRefraction = {
            S: { x: 260, y: 130 },
            P: { x: 450, y: AXE_Y },
            init() {
                const p = preparerCanvas('canvas-refraction', LARGEUR, HAUTEUR);
                this.canvas = p.canvas; this.ctx = p.ctx;
                document.getElementById('refraction-n1').addEventListener('change', () => this.dessiner());
                document.getElementById('refraction-n2').addEventListener('change', () => this.dessiner());
                rendrePoignéeDéplaçable(this.canvas,
                    () => this.S,
                    (pt) => { this.S.x = clamp(pt.x, 180, 720); this.S.y = clamp(pt.y, 80, AXE_Y - 20); },
                    22, () => this.dessiner());
                this.dessiner();
            },
            dessiner() {
                const ctx = this.ctx, P = this.P, S = this.S;
                const n1 = parseFloat(document.getElementById('refraction-n1').value);
                const n2 = parseFloat(document.getElementById('refraction-n2').value);
                ctx.clearRect(0, 0, LARGEUR, HAUTEUR);

                // milieux
                ctx.fillStyle = 'rgba(174,214,241,0.35)';
                ctx.fillRect(0, 0, LARGEUR, AXE_Y);
                ctx.fillStyle = 'rgba(46,134,193,0.25)';
                ctx.fillRect(0, AXE_Y, LARGEUR, HAUTEUR - AXE_Y);
                ctx.strokeStyle = '#2874a6'; ctx.lineWidth = 3;
                ctx.beginPath(); ctx.moveTo(80, AXE_Y); ctx.lineTo(820, AXE_Y); ctx.stroke();

                ctx.fillStyle = '#1c2833'; ctx.font = '13px sans-serif';
                ctx.fillText('Milieu 1 (n₁ = ' + n1.toFixed(2) + ')', 90, 30);
                ctx.fillText('Milieu 2 (n₂ = ' + n2.toFixed(2) + ')', 90, HAUTEUR - 20);

                dessinerSegment(ctx, 450, 60, 450, HAUTEUR - 60, '#95a5a6', 1.2, true);

                // angle d'incidence
                const dx = P.x - S.x, dy = P.y - S.y;
                const i1 = Math.atan2(Math.abs(dx), dy);

                dessinerFleche(ctx, S.x, S.y, P.x, P.y, '#f39c12', 3);
                // rayon réfléchi partiel (faible intensité, pédagogique)
                dessinerFleche(ctx, P.x, P.y, 2 * P.x - S.x, S.y, '#f39c12', 1.3, true);

                const sinI2 = (n1 / n2) * Math.sin(i1);
                let texteResultat;
                if (Math.abs(sinI2) > 1) {
                    // réflexion totale : pas de rayon réfracté
                    texteResultat = `<strong>Angle d'incidence :</strong> i₁ = ${rad2deg(i1).toFixed(1)}°<br>` +
                        `<span class="alerte">Réflexion totale interne : aucun rayon ne traverse la surface (n₁ &gt; n₂ et l'angle dépasse l'angle critique).</span>`;
                } else {
                    const i2 = Math.asin(sinI2);
                    const sens = dx >= 0 ? 1 : -1;
                    const long = 160;
                    const T = { x: P.x + sens * Math.sin(i2) * long, y: P.y + Math.cos(i2) * long };
                    dessinerFleche(ctx, P.x, P.y, T.x, T.y, '#c0392b', 3);
                    ctx.fillStyle = '#1c2833'; ctx.font = 'bold 14px sans-serif';
                    ctx.fillText('i₁ = ' + rad2deg(i1).toFixed(1) + '°', S.x < 450 ? 460 : 370, AXE_Y - 15);
                    ctx.fillText('i₂ = ' + rad2deg(i2).toFixed(1) + '°', T.x > 450 ? 370 : 460, AXE_Y + 30);
                    texteResultat = `<strong>Angle d'incidence :</strong> i₁ = ${rad2deg(i1).toFixed(1)}°&nbsp;&nbsp;|&nbsp;&nbsp;` +
                        `<strong>Angle de réfraction :</strong> i₂ = ${rad2deg(i2).toFixed(1)}°<br>` +
                        `n₁·sin(i₁) = ${(n1 * Math.sin(i1)).toFixed(3)} &nbsp;=&nbsp; n₂·sin(i₂) = ${(n2 * Math.sin(i2)).toFixed(3)}`;
                }

                ctx.fillStyle = '#1c2833'; ctx.beginPath(); ctx.arc(P.x, P.y, 4, 0, 7); ctx.fill();
                dessinerPoignee(ctx, S.x, S.y);

                document.getElementById('resultats-refraction').innerHTML = texteResultat;
            }
        };

        // ============================================================
        // 3. MIROIRS SPHÉRIQUES
        // ============================================================
        const simMiroir = {
            Mx: 650,
            xo: 320,
            ho: 60,
            init() {
                const p = preparerCanvas('canvas-miroirs', LARGEUR, HAUTEUR);
                this.canvas = p.canvas; this.ctx = p.ctx;
                document.getElementById('miroir-type').addEventListener('change', () => this.dessiner());
                document.getElementById('miroir-focale').addEventListener('input', (e) => {
                    document.getElementById('miroir-focale-val').textContent = e.target.value;
                    this.dessiner();
                });
                rendrePoignéeDéplaçable(this.canvas,
                    () => ({ x: this.xo, y: AXE_Y - this.ho }),
                    (pt) => { this.xo = clamp(pt.x, 150, this.Mx - 60); },
                    24, () => this.dessiner());
                this.dessiner();
            },
            dessiner() {
                const ctx = this.ctx, Mx = this.Mx;
                const estConcave = document.getElementById('miroir-type').value === 'concave';
                const fMag = parseFloat(document.getElementById('miroir-focale').value);
                const f = estConcave ? fMag : -fMag;
                ctx.clearRect(0, 0, LARGEUR, HAUTEUR);
                dessinerAxeOptique(ctx, AXE_Y, 60, 820);

                const Fx = Mx - f, Cx = Mx - 2 * f;

                // miroir (arc)
                ctx.beginPath();
                const courbure = estConcave ? 22 : -22;
                ctx.moveTo(Mx, 90);
                ctx.quadraticCurveTo(Mx + courbure, AXE_Y, Mx, 360);
                ctx.strokeStyle = '#1c2833'; ctx.lineWidth = 5; ctx.stroke();
                // hachures à l'arrière
                ctx.strokeStyle = '#7f8c8d'; ctx.lineWidth = 1;
                for (let y = 95; y <= 355; y += 16) {
                    ctx.beginPath(); ctx.moveTo(Mx, y); ctx.lineTo(Mx + 12, y + 10); ctx.stroke();
                }

                // F et C
                function marqueur(x, reel, label) {
                    ctx.beginPath(); ctx.arc(x, AXE_Y, 4, 0, 7);
                    ctx.fillStyle = reel ? '#117a65' : '#a569bd'; ctx.fill();
                    ctx.font = '13px sans-serif'; ctx.fillText(label, x - 8, AXE_Y + 22);
                }
                marqueur(Fx, estConcave, 'F');
                marqueur(Cx, estConcave, 'C');

                // objet
                const yo = AXE_Y - this.ho;
                dessinerFleche(ctx, this.xo, AXE_Y, this.xo, yo, '#f4d03f', 3.5);
                dessinerPoignee(ctx, this.xo, yo, '#f39c12');

                const do_ = Mx - this.xo;
                let texte;
                if (Math.abs(do_ - f) < 2) {
                    texte = `<strong>Objet à la distance focale :</strong> les rayons émergents sont parallèles, l'image se forme à l'infini.`;
                } else {
                    const di = (do_ * f) / (do_ - f);
                    const m = -di / do_;
                    const xi = Mx - di;
                    const hi = m * this.ho;
                    const yi = AXE_Y - hi;
                    const reel = di > 0;

                    // rayon 1 : parallèle à l'axe puis passe par F (ou semble en venir)
                    const hitP1 = { x: Mx, y: yo };
                    dessinerSegment(ctx, this.xo, yo, hitP1.x, hitP1.y, '#5dade2', 1.8);
                    this.tracerRayonPrincipal(ctx, hitP1, { x: xi, y: yi }, reel);

                    // rayon 3 : passe par le centre de courbure C, se réfléchit sur lui-même
                    const dirC = normaliserVecteur({ x: Cx - this.xo, y: AXE_Y - yo });
                    if (Math.abs(dirC.x) > 1e-6) {
                        const t = (Mx - this.xo) / dirC.x;
                        const hitP3 = { x: Mx, y: yo + t * dirC.y };
                        dessinerSegment(ctx, this.xo, yo, hitP3.x, hitP3.y, '#a569bd', 1.8);
                        this.tracerRayonPrincipal(ctx, hitP3, { x: xi, y: yi }, reel);
                    }

                    // image
                    dessinerFleche(ctx, xi, AXE_Y, xi, yi, reel ? '#e74c3c' : '#e74c3c', 3);
                    if (!reel) {
                        ctx.save(); ctx.globalAlpha = 0.55;
                        dessinerFleche(ctx, xi, AXE_Y, xi, yi, '#e74c3c', 3, true);
                        ctx.restore();
                    }

                    texte = `<strong>Distance objet :</strong> OA = ${do_.toFixed(0)} px&nbsp;&nbsp;` +
                        `<strong>Distance focale :</strong> OF = ${f.toFixed(0)} px<br>` +
                        `<strong>Distance image :</strong> OA' = ${di.toFixed(0)} px&nbsp;&nbsp;` +
                        `<strong>Grandissement :</strong> γ = ${m.toFixed(2)}<br>` +
                        `Image ${reel ? '<strong>réelle</strong>' : '<strong>virtuelle</strong>'}, ` +
                        `${m < 0 ? 'renversée' : 'droite'}, ` +
                        `${Math.abs(m) > 1 ? 'agrandie' : 'réduite'} (${Math.abs(m).toFixed(2)}×).`;
                }
                document.getElementById('resultats-miroirs').innerHTML = texte;
            },
            // trace la portion réfléchie d'un rayon principal à partir de son point d'impact
            tracerRayonPrincipal(ctx, impact, image, reel) {
                if (reel) {
                    dessinerSegment(ctx, impact.x, impact.y, image.x, image.y, '#5dade2', 1.8);
                } else {
                    const dir = normaliserVecteur({ x: impact.x - image.x, y: impact.y - image.y });
                    const bout = { x: impact.x + dir.x * 220, y: impact.y + dir.y * 220 };
                    dessinerSegment(ctx, impact.x, impact.y, bout.x, bout.y, '#5dade2', 1.8);
                    dessinerSegment(ctx, impact.x, impact.y, image.x, image.y, '#5dade2', 1.2, true);
                }
            }
        };

        // ============================================================
        // 4. LENTILLES MINCES
        // ============================================================
        const simLentille = {
            Lx: 450,
            xo: 220,
            ho: 60,
            init() {
                const p = preparerCanvas('canvas-lentilles', LARGEUR, HAUTEUR);
                this.canvas = p.canvas; this.ctx = p.ctx;
                document.getElementById('lentille-type').addEventListener('change', () => this.dessiner());
                document.getElementById('lentille-focale').addEventListener('input', (e) => {
                    document.getElementById('lentille-focale-val').textContent = e.target.value;
                    this.dessiner();
                });
                rendrePoignéeDéplaçable(this.canvas,
                    () => ({ x: this.xo, y: AXE_Y - this.ho }),
                    (pt) => { this.xo = clamp(pt.x, 100, this.Lx - 40); },
                    24, () => this.dessiner());
                this.dessiner();
            },
            dessiner() {
                const ctx = this.ctx, Lx = this.Lx;
                const convergente = document.getElementById('lentille-type').value === 'convergente';
                const fMag = parseFloat(document.getElementById('lentille-focale').value);
                const f = convergente ? fMag : -fMag;
                ctx.clearRect(0, 0, LARGEUR, HAUTEUR);
                dessinerAxeOptique(ctx, AXE_Y, 60, 820);

                // lentille (symbole flèches)
                ctx.strokeStyle = '#1c2833'; ctx.lineWidth = 4;
                ctx.beginPath(); ctx.moveTo(Lx, 90); ctx.lineTo(Lx, 360); ctx.stroke();
                if (convergente) {
                    dessinerTeteFleche(ctx, Lx, 90, 0);
                    dessinerTeteFleche(ctx, Lx, 360, Math.PI);
                } else {
                    dessinerTeteFlecheDiv(ctx, Lx, 90);
                    dessinerTeteFlecheDiv(ctx, Lx, 360);
                }

                const Fx = Lx - f, Fpx = Lx + f;
                function marqueur(x, reel, label) {
                    ctx.beginPath(); ctx.arc(x, AXE_Y, 4, 0, 7);
                    ctx.fillStyle = reel ? '#117a65' : '#a569bd'; ctx.fill();
                    ctx.font = '13px sans-serif'; ctx.fillStyle = '#1c2833'; ctx.fillText(label, x - 8, AXE_Y + 22);
                }
                marqueur(Fx, true, 'F');
                marqueur(Fpx, true, "F'");

                const yo = AXE_Y - this.ho;
                dessinerFleche(ctx, this.xo, AXE_Y, this.xo, yo, '#f4d03f', 3.5);
                dessinerPoignee(ctx, this.xo, yo, '#f39c12');

                const do_ = Lx - this.xo;
                let texte;
                if (Math.abs(do_ - f) < 2) {
                    texte = `<strong>Objet dans le plan focal objet :</strong> les rayons émergents sont parallèles, l'image se forme à l'infini.`;
                } else {
                    const di = (do_ * f) / (do_ - f);
                    const m = -di / do_;
                    const xi = Lx + di;
                    const hi = m * this.ho;
                    const yi = AXE_Y - hi;
                    const reel = di > 0;

                    // rayon "à travers le centre" : toujours rectiligne
                    const dirCentre = normaliserVecteur({ x: Lx - this.xo, y: AXE_Y - yo });
                    const boutCentre = { x: this.xo + dirCentre.x * 700, y: yo + dirCentre.y * 700 };
                    dessinerSegment(ctx, this.xo, yo, boutCentre.x, boutCentre.y, '#a569bd', 1.6);

                    // rayon parallèle à l'axe puis vers F'
                    const hitP1 = { x: Lx, y: yo };
                    dessinerSegment(ctx, this.xo, yo, hitP1.x, hitP1.y, '#5dade2', 1.8);
                    if (reel) {
                        dessinerSegment(ctx, hitP1.x, hitP1.y, xi, yi, '#5dade2', 1.8);
                    } else {
                        const dir = normaliserVecteur({ x: hitP1.x - xi, y: hitP1.y - yi });
                        const bout = { x: hitP1.x + dir.x * 220, y: hitP1.y + dir.y * 220 };
                        dessinerSegment(ctx, hitP1.x, hitP1.y, bout.x, bout.y, '#5dade2', 1.8);
                        dessinerSegment(ctx, hitP1.x, hitP1.y, xi, yi, '#5dade2', 1.2, true);
                    }

                    dessinerFleche(ctx, xi, AXE_Y, xi, yi, '#e74c3c', 3, !reel);

                    texte = `<strong>Distance objet :</strong> OA = ${do_.toFixed(0)} px&nbsp;&nbsp;` +
                        `<strong>Distance focale :</strong> OF' = ${f.toFixed(0)} px<br>` +
                        `<strong>Distance image :</strong> OA' = ${di.toFixed(0)} px&nbsp;&nbsp;` +
                        `<strong>Grandissement :</strong> γ = ${m.toFixed(2)}<br>` +
                        `Image ${reel ? '<strong>réelle</strong>' : '<strong>virtuelle</strong>'}, ` +
                        `${m < 0 ? 'renversée' : 'droite'}, ` +
                        `${Math.abs(m) > 1 ? 'agrandie' : 'réduite'} (${Math.abs(m).toFixed(2)}×).`;
                }
                document.getElementById('resultats-lentilles').innerHTML = texte;
            }
        };
        function dessinerTeteFleche(ctx, x, y, angleBase) {
            ctx.save(); ctx.fillStyle = '#1c2833';
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x - 8, y + (angleBase === 0 ? 14 : -14));
            ctx.lineTo(x + 8, y + (angleBase === 0 ? 14 : -14));
            ctx.closePath(); ctx.fill(); ctx.restore();
        }
        function dessinerTeteFlecheDiv(ctx, x, y) {
            ctx.save(); ctx.strokeStyle = '#1c2833'; ctx.lineWidth = 3;
            const s = y < AXE_Y ? 1 : -1;
            ctx.beginPath();
            ctx.moveTo(x - 9, y - s * 4); ctx.lineTo(x, y + s * 10); ctx.lineTo(x + 9, y - s * 4);
            ctx.stroke(); ctx.restore();
        }

        // ============================================================
        // 5. DIOPTRE PLAN
        // ============================================================
        const simDioptre = {
            profondeur: 140,
            init() {
                const p = preparerCanvas('canvas-dioptres', LARGEUR, HAUTEUR);
                this.canvas = p.canvas; this.ctx = p.ctx;
                document.getElementById('dioptre-n1').addEventListener('change', () => this.dessiner());
                document.getElementById('dioptre-n2').addEventListener('change', () => this.dessiner());
                rendrePoignéeDéplaçable(this.canvas,
                    () => ({ x: 450, y: AXE_Y + this.profondeur }),
                    (pt) => { this.profondeur = clamp(pt.y - AXE_Y, 40, 220); },
                    24, () => this.dessiner());
                this.dessiner();
            },
            dessiner() {
                const ctx = this.ctx;
                const n1 = parseFloat(document.getElementById('dioptre-n1').value);
                const n2 = parseFloat(document.getElementById('dioptre-n2').value);
                ctx.clearRect(0, 0, LARGEUR, HAUTEUR);

                ctx.fillStyle = 'rgba(174,214,241,0.30)'; ctx.fillRect(0, 0, LARGEUR, AXE_Y);
                ctx.fillStyle = 'rgba(46,134,193,0.28)'; ctx.fillRect(0, AXE_Y, LARGEUR, HAUTEUR - AXE_Y);
                ctx.strokeStyle = '#2874a6'; ctx.lineWidth = 3;
                ctx.beginPath(); ctx.moveTo(60, AXE_Y); ctx.lineTo(840, AXE_Y); ctx.stroke();
                ctx.fillStyle = '#1c2833'; ctx.font = '13px sans-serif';
                ctx.fillText('Milieu 1 (observateur), n₁ = ' + n1.toFixed(2), 70, 28);
                ctx.fillText('Milieu 2 (objet), n₂ = ' + n2.toFixed(2), 70, HAUTEUR - 18);

                const O = { x: 450, y: AXE_Y + this.profondeur };
                const oeil = { x: 760, y: 90 };

                // symbole oeil
                ctx.fillStyle = '#1c2833'; ctx.font = '26px sans-serif'; ctx.fillText('👁', oeil.x - 12, oeil.y + 8);

                const offsets = [-55, 55];
                let uneTIR = false;
                const apparentesY = [];
                offsets.forEach(offset => {
                    const Q = { x: 450 + offset, y: AXE_Y };
                    const dx = Q.x - O.x, dy = Q.y - O.y;
                    const theta2 = Math.atan2(Math.abs(dx), Math.abs(dy));
                    const sinT1 = (n2 / n1) * Math.sin(theta2);
                    dessinerSegment(ctx, O.x, O.y, Q.x, Q.y, '#f39c12', 2);
                    if (Math.abs(sinT1) > 1) { uneTIR = true; return; }
                    const theta1 = Math.asin(sinT1);
                    const sens = offset >= 0 ? 1 : -1;
                    const long = 150;
                    const sortie = { x: Q.x + sens * Math.sin(theta1) * long, y: Q.y - Math.cos(theta1) * long };
                    dessinerSegment(ctx, Q.x, Q.y, sortie.x, sortie.y, '#c0392b', 2);
                    // extension pointillée vers l'image apparente
                    const pente = (sortie.y - Q.y) / (sortie.x - Q.x);
                    const yApp = Q.y + pente * (450 - Q.x);
                    apparentesY.push(yApp);
                    dessinerSegment(ctx, Q.x, Q.y, 450, yApp, '#c0392b', 1.2, true);
                });

                const profondeurApparente = this.profondeur * (n1 / n2);
                const yImgApparente = AXE_Y + profondeurApparente;
                ctx.setLineDash([3, 3]);
                ctx.strokeStyle = '#117a65'; ctx.lineWidth = 1.5;
                ctx.beginPath(); ctx.arc(450, yImgApparente, 7, 0, 7); ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = '#117a65'; ctx.font = 'bold 12px sans-serif';
                ctx.fillText("image apparente", 460, yImgApparente + 4);

                // objet réel
                ctx.fillStyle = '#f39c12';
                ctx.beginPath(); ctx.arc(O.x, O.y, 7, 0, 7); ctx.fill();
                ctx.strokeStyle = 'white'; ctx.lineWidth = 2; ctx.stroke();
                ctx.fillStyle = '#1c2833'; ctx.font = 'bold 12px sans-serif';
                ctx.fillText('objet réel', O.x + 12, O.y + 4);

                document.getElementById('resultats-dioptres').innerHTML =
                    `<strong>Profondeur réelle :</strong> HA = ${this.profondeur.toFixed(0)} px&nbsp;&nbsp;` +
                    `<strong>Profondeur apparente :</strong> HA' = HA × (n₁/n₂) = ${profondeurApparente.toFixed(0)} px<br>` +
                    (uneTIR ? `<span class="alerte">Un des rayons subit une réflexion totale (angle trop grand).</span><br>` : '') +
                    `Formule valable en incidence quasi normale (petits angles) — c'est le cas classique de la "profondeur apparente" d'une piscine.`;
            }
        };

        // ============================================================
        // 6. PRISME ET DISPERSION
        // ============================================================
        const simPrisme = {
            S: { x: 200, y: 200 },
            couleurs: [
                { nom: 'Rouge', n: 1.45, couleur: '#e74c3c' },
                { nom: 'Orange', n: 1.48, couleur: '#e67e22' },
                { nom: 'Jaune', n: 1.51, couleur: '#f1c40f' },
                { nom: 'Vert', n: 1.54, couleur: '#27ae60' },
                { nom: 'Bleu', n: 1.58, couleur: '#2980b9' },
                { nom: 'Violet', n: 1.62, couleur: '#8e44ad' }
            ],
            init() {
                const p = preparerCanvas('canvas-prisme', LARGEUR, HAUTEUR);
                this.canvas = p.canvas; this.ctx = p.ctx;
                document.getElementById('prisme-angle').addEventListener('input', (e) => {
                    document.getElementById('prisme-angle-val').textContent = e.target.value;
                    this.dessiner();
                });
                rendrePoignéeDéplaçable(this.canvas,
                    () => this.S,
                    (pt) => { this.S.x = clamp(pt.x, 90, 340); this.S.y = clamp(pt.y, 130, 300); },
                    22, () => this.dessiner());
                this.dessiner();
            },
            dessiner() {
                const ctx = this.ctx;
                const A = parseFloat(document.getElementById('prisme-angle').value);
                ctx.clearRect(0, 0, LARGEUR, HAUTEUR);

                const apex = { x: 470, y: 100 };
                const H = 230;
                const demiBase = H * Math.tan(deg2rad(A / 2));
                const baseG = { x: apex.x - demiBase, y: apex.y + H };
                const baseD = { x: apex.x + demiBase, y: apex.y + H };
                const centroid = { x: (apex.x + baseG.x + baseD.x) / 3, y: (apex.y + baseG.y + baseD.y) / 3 };

                // corps du prisme
                ctx.beginPath(); ctx.moveTo(apex.x, apex.y); ctx.lineTo(baseG.x, baseG.y); ctx.lineTo(baseD.x, baseD.y); ctx.closePath();
                ctx.fillStyle = 'rgba(174,214,241,0.35)'; ctx.fill();
                ctx.strokeStyle = '#2874a6'; ctx.lineWidth = 2; ctx.stroke();

                const hit1 = { x: apex.x + 0.55 * (baseG.x - apex.x), y: apex.y + 0.55 * (baseG.y - apex.y) };
                const normale1 = normaleExterieure(apex, baseG, centroid);
                const normale2 = normaleExterieure(apex, baseD, centroid);

                const dirIncident = normaliserVecteur({ x: hit1.x - this.S.x, y: hit1.y - this.S.y });
                dessinerFleche(ctx, this.S.x, this.S.y, hit1.x, hit1.y, '#f5f5f5', 3);
                dessinerPoignee(ctx, this.S.x, this.S.y, '#c0392b');

                const angleInc = rad2deg(Math.acos(clamp(-produitScalaire(dirIncident, normale1), -1, 1)));

                let uneTIR = false;
                let deviationJaune = null;
                this.couleurs.forEach(c => {
                    const r1 = refracterVecteur(dirIncident, normale1, 1.0, c.n);
                    if (r1.tir) { uneTIR = true; return; }
                    const inter = intersectionRayonSegment(hit1, r1.dir, apex, baseD);
                    if (!inter) return;
                    dessinerSegment(ctx, hit1.x, hit1.y, inter.x, inter.y, c.couleur, 2);

                    const r2 = refracterVecteur(r1.dir, normale2, c.n, 1.0);
                    if (r2.tir) { uneTIR = true; return; }
                    const sortie = { x: inter.x + r2.dir.x * 220, y: inter.y + r2.dir.y * 220 };
                    dessinerSegment(ctx, inter.x, inter.y, sortie.x, sortie.y, c.couleur, 2.2);

                    if (c.nom === 'Jaune') {
                        const angleEntreeSortie = rad2deg(Math.acos(clamp(produitScalaire(dirIncident, r2.dir), -1, 1)));
                        deviationJaune = angleEntreeSortie;
                    }
                });

                document.getElementById('resultats-prisme').innerHTML =
                    `<strong>Angle au sommet :</strong> A = ${A.toFixed(0)}°&nbsp;&nbsp;` +
                    `<strong>Angle d'incidence :</strong> i₁ = ${angleInc.toFixed(1)}°<br>` +
                    (deviationJaune !== null ? `<strong>Déviation (rayon jaune) :</strong> D ≈ ${deviationJaune.toFixed(1)}°<br>` : '') +
                    (uneTIR ? `<span class="alerte">Certains rayons subissent une réflexion totale interne (angle trop grand) et ne ressortent pas du prisme.</span><br>` : '') +
                    `Indices exagérés à des fins pédagogiques (dispersion réelle du verre : Δn ≈ 0,01 à 0,02 seulement).`;
            }
        };

        // ============================================================
        // 7. ASSOCIATION DE DEUX LENTILLES
        // ============================================================
        const simDeuxLentilles = {
            xo: 150,
            ho: 55,
            init() {
                const p = preparerCanvas('canvas-deux-lentilles', LARGEUR, HAUTEUR);
                this.canvas = p.canvas; this.ctx = p.ctx;
                ['dl-f1', 'dl-f2', 'dl-dist'].forEach(id => {
                    document.getElementById(id).addEventListener('input', (e) => {
                        document.getElementById(id + '-val').textContent = e.target.value;
                        this.dessiner();
                    });
                });
                rendrePoignéeDéplaçable(this.canvas,
                    () => ({ x: this.xo, y: AXE_Y - this.ho }),
                    (pt) => {
                        const L1x = 260;
                        this.xo = clamp(pt.x, 60, L1x - 40);
                    },
                    24, () => this.dessiner());
                this.dessiner();
            },
            // dessine une lentille + rayons pour un étage, renvoie les caractéristiques de l'image
            dessinerEtage(ctx, Lx, f, objX, objY, ho) {
                ctx.strokeStyle = '#1c2833'; ctx.lineWidth = 3;
                ctx.beginPath(); ctx.moveTo(Lx, 90); ctx.lineTo(Lx, 360); ctx.stroke();
                const conv = f > 0;
                if (conv) { dessinerTeteFleche(ctx, Lx, 90, 0); dessinerTeteFleche(ctx, Lx, 360, Math.PI); }
                else { dessinerTeteFlecheDiv(ctx, Lx, 90); dessinerTeteFlecheDiv(ctx, Lx, 360); }

                const do_ = Lx - objX;
                if (Math.abs(do_ - f) < 2 || Math.abs(do_) < 1) return null;
                const di = (do_ * f) / (do_ - f);
                const m = -di / do_;
                const xi = Lx + di;
                const hi = m * ho;
                const yi = AXE_Y - hi;
                const reel = di > 0;

                const dirCentre = normaliserVecteur({ x: Lx - objX, y: AXE_Y - objY });
                const boutCentre = { x: objX + dirCentre.x * 900, y: objY + dirCentre.y * 900 };
                dessinerSegment(ctx, objX, objY, boutCentre.x, boutCentre.y, '#a569bd', 1.4);

                const hitP1 = { x: Lx, y: objY };
                dessinerSegment(ctx, objX, objY, hitP1.x, hitP1.y, '#5dade2', 1.6);
                if (reel) {
                    dessinerSegment(ctx, hitP1.x, hitP1.y, xi, yi, '#5dade2', 1.6);
                } else {
                    const dir = normaliserVecteur({ x: hitP1.x - xi, y: hitP1.y - yi });
                    const bout = { x: hitP1.x + dir.x * 260, y: hitP1.y + dir.y * 260 };
                    dessinerSegment(ctx, hitP1.x, hitP1.y, bout.x, bout.y, '#5dade2', 1.6);
                    dessinerSegment(ctx, hitP1.x, hitP1.y, xi, yi, '#5dade2', 1.1, true);
                }
                return { do_, di, m, xi, yi, hi, reel };
            },
            dessiner() {
                const ctx = this.ctx;
                const f1 = parseFloat(document.getElementById('dl-f1').value);
                const f2 = parseFloat(document.getElementById('dl-f2').value);
                const D = parseFloat(document.getElementById('dl-dist').value);
                const L1x = 260, L2x = L1x + D;
                ctx.clearRect(0, 0, LARGEUR, HAUTEUR);
                dessinerAxeOptique(ctx, AXE_Y, 40, 860);

                const yo = AXE_Y - this.ho;
                dessinerFleche(ctx, this.xo, AXE_Y, this.xo, yo, '#f4d03f', 3.2);
                dessinerPoignee(ctx, this.xo, yo, '#f39c12');

                const etage1 = this.dessinerEtage(ctx, L1x, f1, this.xo, yo, this.ho);
                let texte;
                if (!etage1) {
                    texte = `<strong>Lentille 1 :</strong> objet dans le plan focal — image à l'infini, impossible de poursuivre le tracé.`;
                } else {
                    // image 1 = objet 2 (marqueur intermédiaire)
                    ctx.save(); ctx.globalAlpha = 0.6;
                    dessinerFleche(ctx, etage1.xi, AXE_Y, etage1.xi, etage1.yi, '#f39c12', 2.5, !etage1.reel);
                    ctx.restore();
                    ctx.fillStyle = '#7d6608'; ctx.font = '12px sans-serif';
                    ctx.fillText("image 1 / objet 2", etage1.xi + 8, AXE_Y - 8);

                    const etage2 = this.dessinerEtage(ctx, L2x, f2, etage1.xi, etage1.yi, etage1.hi);
                    if (!etage2) {
                        texte = `<strong>Image 1 :</strong> OA' = ${etage1.di.toFixed(0)} px (γ₁ = ${etage1.m.toFixed(2)})<br>` +
                            `<strong>Lentille 2 :</strong> objet 2 dans le plan focal — image finale à l'infini.`;
                    } else {
                        dessinerFleche(ctx, etage2.xi, AXE_Y, etage2.xi, etage2.yi, '#e74c3c', 3, !etage2.reel);
                        const mTotal = etage1.m * etage2.m;
                        texte = `<strong>Étage 1 :</strong> OA'₁ = ${etage1.di.toFixed(0)} px, γ₁ = ${etage1.m.toFixed(2)}<br>` +
                            `<strong>Étage 2 :</strong> OA'₂ = ${etage2.di.toFixed(0)} px, γ₂ = ${etage2.m.toFixed(2)}<br>` +
                            `<strong>Grandissement total :</strong> γ = γ₁ × γ₂ = ${mTotal.toFixed(2)}<br>` +
                            `Image finale ${etage2.reel ? '<strong>réelle</strong>' : '<strong>virtuelle</strong>'}, ` +
                            `${mTotal < 0 ? 'renversée' : 'droite'} par rapport à l'objet de départ.`;
                    }
                }
                document.getElementById('resultats-deux-lentilles').innerHTML = texte;
            }
        };

        // ============================================================
        // Initialisation générale (appelée une fois le DOM chargé)
        // ============================================================
        function attacherEcouteurs() {
            simReflexion.init();
            simRefraction.init();
            simMiroir.init();
            simLentille.init();
            simDioptre.init();
            simPrisme.init();
            simDeuxLentilles.init();
        }
