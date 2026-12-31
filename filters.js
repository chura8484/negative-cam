/**
 * Real-time GPU filter engine using WebGL1 with a 2D pixel-processing fallback.
 * Using WebGL ensures filters (especially Negative/Invert) work identically and
 * at high frame rates on iOS Safari, Android Chrome, and desktop browsers.
 */
(function (global) {
  const FILTERS = [
    {
      id: "negative",
      code: 1,
      name: "색반전",
      swatch: "linear-gradient(135deg, #1b2838 0%, #7fd4ff 50%, #ffbf47 100%)",
    },
    {
      id: "original",
      code: 0,
      name: "기본",
      swatch: "linear-gradient(135deg, #3c7cff 0%, #5ee0a0 55%, #ffd25a 100%)",
    },
    {
      id: "bw-negative",
      code: 2,
      name: "흑백반전",
      swatch: "linear-gradient(135deg, #000000 0%, #5c5c5c 50%, #f0f0f0 100%)",
    },
    {
      id: "bw",
      code: 3,
      name: "흑백",
      swatch: "linear-gradient(135deg, #d8d8d8 0%, #6b6b6b 55%, #161616 100%)",
    },
    {
      id: "sepia-negative",
      code: 4,
      name: "세피아반전",
      swatch: "linear-gradient(135deg, #143642 0%, #4b8ea3 52%, #e8c78a 100%)",
    },
    {
      id: "sepia",
      code: 5,
      name: "세피아",
      swatch: "linear-gradient(135deg, #f3ddb3 0%, #b3804d 55%, #3d2817 100%)",
    },
    {
      id: "pop",
      code: 6,
      name: "고대비",
      swatch: "linear-gradient(135deg, #ff4d4d 0%, #ffdd33 50%, #2dd4ff 100%)",
    },
    {
      id: "cyber",
      code: 7,
      name: "네온",
      swatch: "linear-gradient(135deg, #00f5d4 0%, #ff477e 55%, #fee440 100%)",
    },
  ];

  const VERTEX_SHADER_SRC = `
    attribute vec2 a_position;
    attribute vec2 a_texCoord;
    varying vec2 v_texCoord;
    void main() {
      gl_Position = vec4(a_position, 0.0, 1.0);
      v_texCoord = a_texCoord;
    }
  `;

  const FRAGMENT_SHADER_SRC = `
    precision mediump float;
    uniform sampler2D u_image;
    uniform int u_filter;
    uniform float u_intensity;
    varying vec2 v_texCoord;

    vec3 toGray(vec3 c) {
      float g = dot(c, vec3(0.299, 0.587, 0.114));
      return vec3(g);
    }

    vec3 toSepia(vec3 c) {
      return clamp(vec3(
        dot(c, vec3(0.393, 0.769, 0.189)),
        dot(c, vec3(0.349, 0.686, 0.168)),
        dot(c, vec3(0.272, 0.534, 0.131))
      ), 0.0, 1.0);
    }

    vec3 adjustContrastSat(vec3 c, float contrast, float sat) {
      c = (c - 0.5) * contrast + 0.5;
      float g = dot(c, vec3(0.299, 0.587, 0.114));
      return clamp(mix(vec3(g), c, sat), 0.0, 1.0);
    }

    vec3 hueRotate180(vec3 c) {
      // Shift RGB channels smoothly for vibrant retro neon inversion
      float g = dot(c, vec3(0.299, 0.587, 0.114));
      vec3 rotated = vec3(
        c.b * 0.78 + c.g * 0.22,
        c.r * 0.35 + c.b * 0.65,
        c.g * 0.75 + c.r * 0.25
      );
      return clamp(mix(vec3(g), rotated, 1.65), 0.0, 1.0);
    }

    void main() {
      vec4 tex = texture2D(u_image, v_texCoord);
      vec3 orig = tex.rgb;
      vec3 filtered = orig;

      if (u_filter == 1) {
        // Negative (Kids camera invert)
        filtered = 1.0 - orig;
      } else if (u_filter == 2) {
        // B&W Negative
        filtered = 1.0 - toGray(orig);
      } else if (u_filter == 3) {
        // B&W
        filtered = toGray(orig);
      } else if (u_filter == 4) {
        // Sepia Negative
        filtered = 1.0 - toSepia(orig);
      } else if (u_filter == 5) {
        // Sepia
        filtered = toSepia(orig);
      } else if (u_filter == 6) {
        // Pop / High contrast
        filtered = adjustContrastSat(orig, 1.38, 1.35);
      } else if (u_filter == 7) {
        // Neon / Cyber
        filtered = adjustContrastSat(hueRotate180(1.0 - orig), 1.2, 1.25);
      }

      vec3 finalColor = mix(orig, filtered, clamp(u_intensity, 0.0, 1.0));
      gl_FragColor = vec4(finalColor, tex.a);
    }
  `;

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn("Shader compile failed:", gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  class FilterProcessor {
    constructor() {
      this.canvas = document.createElement("canvas");
      this.gl = null;
      this.program = null;
      this.texture = null;
      this.uniforms = {};
      this.ctx2d = null;
      this.useWebGL = false;
      this.initWebGL();
    }

    initWebGL() {
      try {
        const gl =
          this.canvas.getContext("webgl", {
            premultipliedAlpha: false,
            preserveDrawingBuffer: true,
          }) ||
          this.canvas.getContext("experimental-webgl", {
            premultipliedAlpha: false,
            preserveDrawingBuffer: true,
          });

        if (!gl) {
          this.initFallback2D();
          return;
        }

        const vert = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
        const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
        if (!vert || !frag) {
          this.initFallback2D();
          return;
        }

        const program = gl.createProgram();
        gl.attachShader(program, vert);
        gl.attachShader(program, frag);
        gl.linkProgram(program);

        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          console.warn("Program link failed:", gl.getProgramInfoLog(program));
          this.initFallback2D();
          return;
        }

        gl.useProgram(program);

        const posBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
          gl.STATIC_DRAW
        );
        const posLoc = gl.getAttribLocation(program, "a_position");
        gl.enableVertexAttribArray(posLoc);
        gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

        const texBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, texBuffer);
        // Flip Y for HTML video/image sources
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]),
          gl.STATIC_DRAW
        );
        const texLoc = gl.getAttribLocation(program, "a_texCoord");
        gl.enableVertexAttribArray(texLoc);
        gl.vertexAttribPointer(texLoc, 2, gl.FLOAT, false, 0, 0);

        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        this.gl = gl;
        this.program = program;
        this.texture = texture;
        this.uniforms = {
          image: gl.getUniformLocation(program, "u_image"),
          filter: gl.getUniformLocation(program, "u_filter"),
          intensity: gl.getUniformLocation(program, "u_intensity"),
        };
        this.useWebGL = true;
      } catch (err) {
        console.warn("WebGL init error, falling back to 2D:", err);
        this.initFallback2D();
      }
    }

    initFallback2D() {
      this.useWebGL = false;
      this.ctx2d = this.canvas.getContext("2d", { willReadFrequently: true });
    }

    process(source, width, height, filterCode, intensity) {
      if (this.canvas.width !== width || this.canvas.height !== height) {
        this.canvas.width = width;
        this.canvas.height = height;
      }

      if (this.useWebGL) {
        const gl = this.gl;
        gl.viewport(0, 0, width, height);
        gl.useProgram(this.program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.uniform1i(this.uniforms.image, 0);
        gl.uniform1i(this.uniforms.filter, filterCode);
        gl.uniform1f(this.uniforms.intensity, intensity);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return this.canvas;
      }

      // 2D pixel fallback for environments without WebGL
      const ctx = this.ctx2d;
      ctx.drawImage(source, 0, 0, width, height);
      if (filterCode === 0 || intensity <= 0) {
        return this.canvas;
      }

      const imageData = ctx.getImageData(0, 0, width, height);
      const d = imageData.data;
      const t = Math.max(0, Math.min(1, intensity));

      for (let i = 0; i < d.length; i += 4) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        let fr = r;
        let fg = g;
        let fb = b;

        if (filterCode === 1) {
          fr = 255 - r;
          fg = 255 - g;
          fb = 255 - b;
        } else if (filterCode === 2) {
          const gray = 0.299 * r + 0.587 * g + 0.114 * b;
          fr = fg = fb = 255 - gray;
        } else if (filterCode === 3) {
          const gray = 0.299 * r + 0.587 * g + 0.114 * b;
          fr = fg = fb = gray;
        } else if (filterCode === 4 || filterCode === 5) {
          let sr = Math.min(255, 0.393 * r + 0.769 * g + 0.189 * b);
          let sg = Math.min(255, 0.349 * r + 0.686 * g + 0.168 * b);
          let sb = Math.min(255, 0.272 * r + 0.534 * g + 0.131 * b);
          if (filterCode === 4) {
            sr = 255 - sr;
            sg = 255 - sg;
            sb = 255 - sb;
          }
          fr = sr;
          fg = sg;
          fb = sb;
        } else if (filterCode === 6) {
          fr = Math.max(0, Math.min(255, (r - 128) * 1.38 + 128));
          fg = Math.max(0, Math.min(255, (g - 128) * 1.38 + 128));
          fb = Math.max(0, Math.min(255, (b - 128) * 1.38 + 128));
        } else if (filterCode === 7) {
          fr = 255 - b;
          fg = 255 - r;
          fb = 255 - g;
        }

        d[i] = r + (fr - r) * t;
        d[i + 1] = g + (fg - g) * t;
        d[i + 2] = b + (fb - b) * t;
      }

      ctx.putImageData(imageData, 0, 0);
      return this.canvas;
    }
  }

  global.NegativeCamFilters = {
    FILTERS,
    FilterProcessor,
  };
})(window);
