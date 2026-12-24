import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { motion } from 'framer-motion';
import { Compass, Sparkles } from 'lucide-react';
import type { AssetSummary } from '../types/market';
import { formatCompactUsd, formatPct, formatPrice, signalStyle } from '../utils/format';
import { IOS_SPRING, LiquidCard } from './LiquidGlass';

interface Props {
  assets: AssetSummary[];
  theme: 'dark' | 'light';
  onSelectAsset: (asset: AssetSummary) => void;
}

export function ThreeMarketView({ assets, theme, onSelectAsset }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<AssetSummary | null>(null);
  const [filterCat, setFilterCat] = useState<'all' | 'stock' | 'crypto'>('all');

  const filtered =
    filterCat === 'all'
      ? assets
      : assets.filter((a) => a.category === filterCat);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || filtered.length === 0) return;

    const width = container.clientWidth || 800;
    const height = 540;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 1000);
    camera.position.set(0, 14, 34);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Ambient + iridescent studio rim lights
    scene.add(new THREE.AmbientLight(0xdceaff, theme === 'dark' ? 0.85 : 1.15));
    const keyLight = new THREE.PointLight(0x5ac8fa, 45, 90);
    keyLight.position.set(16, 20, 20);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0xbf5af2, 40, 90);
    rimLight.position.set(-18, -10, 16);
    scene.add(rimLight);

    // Subtle glass orbital rings
    const ringGroup = new THREE.Group();
    [8.5, 14.5, 20.5].forEach((radius, idx) => {
      const ringGeo = new THREE.RingGeometry(radius - 0.04, radius + 0.04, 96);
      const ringMat = new THREE.MeshBasicMaterial({
        color: idx === 1 ? 0x5ac8fa : 0xffffff,
        transparent: true,
        opacity: theme === 'dark' ? 0.14 : 0.24,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ringGroup.add(ring);
    });
    scene.add(ringGroup);

    // Floating background star dust
    const dustCount = 260;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 70;
      dustPos[i * 3 + 1] = (Math.random() - 0.5) * 34;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 70;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      color: theme === 'dark' ? 0x9bd8ff : 0x3b82f6,
      size: 0.16,
      transparent: true,
      opacity: 0.55,
    });
    scene.add(new THREE.Points(dustGeo, dustMat));

    // Create luminous Liquid Glass spheres for each US stock & crypto asset
    const galaxy = new THREE.Group();
    const meshes: THREE.Mesh[] = [];
    const meshToAsset = new Map<THREE.Object3D, AssetSummary>();

    const maxCap = Math.max(...filtered.map((a) => a.marketCap), 1);

    filtered.forEach((asset, idx) => {
      const isStock = asset.category === 'stock';
      const angle = (idx / filtered.length) * Math.PI * 2;
      const ringRadius = isStock ? 10.2 + (idx % 3) * 3.1 : 13.8 + (idx % 3) * 3.2;
      const x = Math.cos(angle) * ringRadius;
      const z = Math.sin(angle) * ringRadius;
      const y = Math.max(-6, Math.min(7, asset.changePercent24h * 0.95));

      const radius = 0.72 + Math.pow(asset.marketCap / maxCap, 0.28) * 1.45;
      const colorHex =
        asset.changePercent24h >= 2.5
          ? 0x30d158
          : asset.changePercent24h >= 0
            ? 0x5ac8fa
            : asset.changePercent24h > -2
              ? 0xff9f0a
              : 0xff453a;

      const geo = isStock
        ? new THREE.IcosahedronGeometry(radius, 3)
        : new THREE.OctahedronGeometry(radius * 1.06, 2);

      const mat = new THREE.MeshPhysicalMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.24,
        roughness: 0.14,
        metalness: 0.1,
        transmission: 0.52,
        thickness: 1.4,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        transparent: true,
        opacity: 0.92,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      galaxy.add(mesh);
      meshes.push(mesh);
      meshToAsset.set(mesh, asset);

      // Vertical stem down to orbital plane to visualize elevation (+/- return)
      const stemGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x, 0, z),
        new THREE.Vector3(x, y, z),
      ]);
      const stemMat = new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.36,
      });
      galaxy.add(new THREE.Line(stemGeo, stemMat));
    });

    scene.add(galaxy);

    // Interactive orbit drag + raycasting hover/click
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(-99, -99);
    let dragging = false;
    let draggedDist = 0;
    let lastX = 0;
    let lastY = 0;
    let targetRotY = 0;
    let targetRotX = 0.14;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      draggedDist = 0;
      lastX = e.clientX;
      lastY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      if (dragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        draggedDist += Math.hypot(dx, dy);
        targetRotY += dx * 0.0065;
        targetRotX = Math.max(-0.45, Math.min(0.65, targetRotX + dy * 0.0045));
        lastX = e.clientX;
        lastY = e.clientY;
      }
    };

    const onPointerUp = () => {
      if (dragging && draggedDist < 6) {
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(meshes);
        if (hits.length > 0) {
          const picked = meshToAsset.get(hits[0].object);
          if (picked) onSelectAsset(picked);
        }
      }
      dragging = false;
    };

    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      if (!dragging) {
        targetRotY += 0.0018;
      }
      galaxy.rotation.y += (targetRotY - galaxy.rotation.y) * 0.08;
      galaxy.rotation.x += (targetRotX - galaxy.rotation.x) * 0.08;
      ringGroup.rotation.y = galaxy.rotation.y * 0.6;
      ringGroup.rotation.x = galaxy.rotation.x;

      // Subtle breathing scale & hover highlight
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(meshes);
      const hitMesh = hits[0]?.object;

      meshes.forEach((m, i) => {
        m.rotation.y = t * 0.35 + i * 0.4;
        const targetScale = m === hitMesh ? 1.28 : 1.0;
        m.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.12);
      });

      if (hitMesh) {
        const found = meshToAsset.get(hitMesh) ?? null;
        setHovered((prev) => (prev?.symbol === found?.symbol ? prev : found));
        dom.style.cursor = 'pointer';
      } else {
        setHovered((prev) => (prev ? null : prev));
        dom.style.cursor = dragging ? 'grabbing' : 'grab';
      }

      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(320, Math.floor(entry.contentRect.width));
        camera.aspect = w / height;
        camera.updateProjectionMatrix();
        renderer.setSize(w, height);
      }
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.dispose();
    };
  }, [filtered, theme, onSelectAsset]);

  return (
    <LiquidCard className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-[#5AC8FA]" />
            <h2 className="text-lg font-semibold tracking-tight">
              3D 液态市场星系视图
            </h2>
          </div>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
            球体体积 = 市值规模 · 垂直高度 = 24h 动量涨跌 · 拖拽旋转并点击任意节点直达 AI 交易分析
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {(['all', 'stock', 'crypto'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCat(cat)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer transition-all ${
                filterCat === cat ? 'liquid-pill-active' : ''
              }`}
              style={{
                color: filterCat === cat ? 'var(--text-primary)' : 'var(--text-secondary)',
                background: filterCat === cat ? undefined : 'rgba(255,255,255,0.06)',
              }}
            >
              {cat === 'all' ? '全市场' : cat === 'stock' ? '美股星环' : '加密星环'}
            </button>
          ))}
        </div>
      </div>

      <div className="relative rounded-[22px] overflow-hidden border border-white/10">
        <div ref={mountRef} className="w-full h-[540px]" />

        {/* Floating HUD Legend */}
        <div className="pointer-events-none absolute top-3.5 left-3.5 flex flex-wrap gap-2 text-[11px]">
          <span className="liquid-glass rounded-full px-3 py-1">
            Engine · Three.js WebGL PBR
          </span>
          <span className="liquid-glass rounded-full px-3 py-1 flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#30D158]" /> 强势多头
            <span className="ml-2 h-2 w-2 rounded-full bg-[#5AC8FA]" /> 温和偏多
            <span className="ml-2 h-2 w-2 rounded-full bg-[#FF453A]" /> 承压回落
          </span>
        </div>

        {/* Hovered Asset Floating Liquid Glass Inspector */}
        {hovered && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={IOS_SPRING}
            className="liquid-glass-strong absolute bottom-4 left-4 right-4 sm:right-auto sm:w-[330px] rounded-[22px] p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold">{hovered.displaySymbol}</span>
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {hovered.zhName}
                  </span>
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  {hovered.sector} · 市值 {formatCompactUsd(hovered.marketCap)}
                </div>
              </div>
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                style={{
                  background: signalStyle(hovered.aiSignal.rating).bg,
                  color: signalStyle(hovered.aiSignal.rating).text,
                  border: `1px solid ${signalStyle(hovered.aiSignal.rating).border}`,
                }}
              >
                AI {hovered.aiSignal.label}
              </span>
            </div>

            <div className="mt-3 flex items-baseline justify-between tabular-nums">
              <span className="text-xl font-bold">{formatPrice(hovered.price)}</span>
              <span
                className="text-sm font-semibold"
                style={{
                  color:
                    hovered.changePercent24h >= 0
                      ? 'var(--signal-bull)'
                      : 'var(--signal-bear)',
                }}
              >
                {formatPct(hovered.changePercent24h)}
              </span>
            </div>

            <div className="mt-2 flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              <Sparkles className="h-3.5 w-3.5 text-[#BF5AF2]" />
              <span>点击该节点展开完整 K 线、热力图与 AI 策略</span>
            </div>
          </motion.div>
        )}
      </div>
    </LiquidCard>
  );
}
