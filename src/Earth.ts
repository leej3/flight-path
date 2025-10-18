import * as THREE from "three";
import { Atmosphere } from "./Atmosphere.ts";
import { getRandomPointOnSphere } from "./Utils.ts";
import {
  ProjectionType,
  isGlobeProjection,
  projectLatLngToVector3,
} from "./Projection.ts";

export class Earth {
  private radius: number;
  private projection: ProjectionType;
  private sphereMesh: THREE.Mesh | null;
  private planeMesh: THREE.Mesh | null;
  private texture: THREE.Texture | null;
  public mesh: THREE.Mesh | null;
  public atmosphere: Atmosphere;
  private onTextureLoaded: (() => void) | null;

  constructor(
    radius: number = 3000,
    onTextureLoaded: (() => void) | null = null,
    projection: ProjectionType = "globe"
  ) {
    this.radius = radius;
    this.projection = projection;
    this.sphereMesh = null;
    this.planeMesh = null;
    this.texture = null;
    this.mesh = null;
    this.atmosphere = new Atmosphere(radius);
    this.onTextureLoaded = onTextureLoaded;
    this.createEarth();
  }

  private createEarth(): void {
    const sphereGeometry = new THREE.SphereGeometry(this.radius, 64, 32);

    // Load the world topology texture
    const textureLoader = new THREE.TextureLoader();
    const worldTexture = textureLoader.load(
      `${import.meta.env.BASE_URL}world.topo.jpg`,
      () => {
        this.texture = worldTexture;
        if (this.onTextureLoaded) {
          this.onTextureLoaded();
        }
      },
      undefined,
      (error) => {
        console.error("Error loading Earth texture:", error);
        if (this.onTextureLoaded) {
          this.onTextureLoaded();
        }
      }
    );

    worldTexture.wrapS = THREE.RepeatWrapping;
    worldTexture.wrapT = THREE.ClampToEdgeWrapping;
    worldTexture.minFilter = THREE.LinearFilter;
    worldTexture.magFilter = THREE.LinearFilter;
    worldTexture.flipY = true;

    const sphereMaterial = new THREE.MeshPhongMaterial({
      map: worldTexture,
      shininess: 10,
    });

    this.sphereMesh = new THREE.Mesh(sphereGeometry, sphereMaterial);
    this.sphereMesh.position.set(0, 0, 0);
    this.sphereMesh.rotation.y = -Math.PI / 2;

    const planeWidth = this.radius * Math.PI * 2;
    const planeHeight = this.radius * Math.PI;
    const planeGeometry = new THREE.PlaneGeometry(planeWidth, planeHeight, 1, 1);
    const planeMaterial = new THREE.MeshPhongMaterial({
      map: worldTexture,
      shininess: 5,
      side: THREE.DoubleSide,
    });

    this.planeMesh = new THREE.Mesh(planeGeometry, planeMaterial);
    this.planeMesh.position.set(0, 0, 0);

    this.applyProjection(this.projection);
  }

  public addToScene(scene: THREE.Scene): void {
    if (this.sphereMesh) {
      scene.add(this.sphereMesh);
    }
    if (this.planeMesh) {
      scene.add(this.planeMesh);
    }
    if (this.atmosphere) {
      this.atmosphere.addToScene(scene);
    }
  }

  public getRandomPointOnSurface(): THREE.Vector3 {
    return getRandomPointOnSphere(this.radius);
  }

  public getRadius(): number {
    return this.radius;
  }

  public setProjection(projection: ProjectionType): void {
    if (this.projection === projection) {
      return;
    }
    this.projection = projection;
    this.applyProjection(projection);
  }

  public getProjection(): ProjectionType {
    return this.projection;
  }

  private applyProjection(projection: ProjectionType): void {
    const globe = isGlobeProjection(projection);
    if (this.sphereMesh) {
      this.sphereMesh.visible = globe;
    }
    if (this.planeMesh) {
      this.planeMesh.visible = !globe;
    }
    this.mesh = globe ? this.sphereMesh : this.planeMesh;
    if (this.atmosphere && this.atmosphere.mesh) {
      this.atmosphere.mesh.visible = globe;
    }
  }

  public latLngToVector3(
    lat: number,
    lng: number,
    altitude: number = 0
  ): THREE.Vector3 {
    return projectLatLngToVector3(lat, lng, this.radius, this.projection, altitude);
  }
}
