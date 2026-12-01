'use client'

import {useEffect,useRef} from 'react'
import * as THREE from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'

/** Physically based refractive droplet in front of the greenhouse photograph. Runs only while on screen. */
export default function DropScene({progress,run,onReady,onFail}:{progress:{current:number},run:{current:boolean},onReady:()=>void,onFail:()=>void}) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const container = host.current
    if (!container) return
    let renderer:THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'})
    } catch {
      onFail()
      return
    }
    const dpr = Math.min(window.devicePixelRatio, window.innerWidth<700 ? 1.25 : 1.75)
    renderer.setPixelRatio(dpr)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.domElement.setAttribute('aria-hidden','true')
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    const environment = pmrem.fromScene(new RoomEnvironment(),0.04).texture
    scene.environment = environment
    const camera = new THREE.PerspectiveCamera(32,1,0.1,40)
    camera.position.set(0,0,6.2)

    // backdrop: the real greenhouse photograph, so the droplet refracts the crop
    const backdropTexture = new THREE.TextureLoader().load('/images/greenhouse.jpg',()=>{backdropTexture.colorSpace = THREE.SRGBColorSpace;onReady()})
    backdropTexture.colorSpace = THREE.SRGBColorSpace
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(16*0.62,9*0.62),new THREE.MeshBasicMaterial({map:backdropTexture,toneMapped:false}))
    backdrop.scale.setScalar(1.7)
    backdrop.position.z = -2.4
    scene.add(backdrop)

    // teardrop profile (tip up), lathed for a smooth, symmetrical droplet
    const profile:THREE.Vector2[] = []
    for (let i=0;i<=96;i++) {
      const t = (i/96)*Math.PI
      profile.push(new THREE.Vector2(Math.max(0,0.92*Math.sin(t)*Math.pow(Math.sin(t/2),1.05)),-Math.cos(t)*1.35))
    }
    const drop = new THREE.Mesh(new THREE.LatheGeometry(profile,160),new THREE.MeshPhysicalMaterial({
      color:'#ffffff',transmission:1,thickness:1.6,ior:1.333,roughness:0.02,metalness:0,
      attenuationColor:new THREE.Color('#bfe9ff'),attenuationDistance:6,envMapIntensity:1.6,
      specularIntensity:1,clearcoat:1,clearcoatRoughness:0.02,
    }))
    scene.add(drop)
    const key = new THREE.DirectionalLight('#ffffff',2.2)
    key.position.set(-3,4,5)
    scene.add(key)

    function size() {
      const width = container!.clientWidth, height = Math.max(container!.clientHeight,1)
      renderer.setSize(width,height,false)
      camera.aspect = width/height
      camera.position.z = camera.aspect<0.8 ? 8 : 6.2
      camera.updateProjectionMatrix()
    }
    size()
    const resize = new ResizeObserver(size)
    resize.observe(container)

    let visible = true, raf = 0, last = 0
    const timer = new THREE.Timer()   // Clock is deprecated; Timer is driven by the animation frame's own timestamp
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const smooth = {p:0}
    function frame(now:number) {
      raf = requestAnimationFrame(frame)
      if (!visible || !run.current || document.hidden) return
      if (now-last < 1000/45) return // 45 fps cap keeps the page light
      last = now
      timer.update(now)
      const time = reduced ? 0 : timer.getElapsed()
      smooth.p += (progress.current-smooth.p)*0.08
      const p = smooth.p
      drop.rotation.y = time*0.18 + p*Math.PI*0.9
      drop.position.y = Math.sin(time*0.7)*0.05
      const scale = 1 + p*0.55
      drop.scale.setScalar(scale)
      backdrop.position.x = -0.35 + p*0.7
      backdrop.position.y = Math.sin(time*0.2)*0.03
      backdrop.scale.setScalar(1.7 + p*0.25)
      renderer.render(scene,camera)
    }
    raf = requestAnimationFrame(frame)
    const observer = new IntersectionObserver(entries=>{visible = entries[0].isIntersecting},{threshold:0.01})
    observer.observe(container)
    const lost = (event:Event)=>{event.preventDefault();onFail()}
    renderer.domElement.addEventListener('webglcontextlost',lost)

    return ()=>{
      cancelAnimationFrame(raf)
      observer.disconnect()
      resize.disconnect()
      renderer.domElement.removeEventListener('webglcontextlost',lost)
      drop.geometry.dispose();(drop.material as THREE.Material).dispose()
      backdrop.geometry.dispose();(backdrop.material as THREE.Material).dispose();backdropTexture.dispose()
      environment.dispose();pmrem.dispose();renderer.dispose()
      renderer.domElement.remove()
    }
  },[progress,run,onReady,onFail])
  return <div className="drop-canvas" ref={host}/>
}
