package de.lt06.client;

import java.awt.image.*;
import java.nio.*;
import org.lwjgl.BufferUtils;
import org.lwjgl.opengl.*;

/** Eigener kleiner Zeichner. Merkt sich den Zustand von Minecraft und stellt ihn danach exakt wieder her. */
final class Gl {
    static final class Tex {
        int id, w, h;
        void size(int nw, int nh) {
            if (id == 0) id = GL11.glGenTextures();
            GL11.glBindTexture(GL11.GL_TEXTURE_2D, id);
            if (nw == w && nh == h) return;
            GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_MIN_FILTER, GL11.GL_LINEAR);
            GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_MAG_FILTER, GL11.GL_LINEAR);
            GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_WRAP_S, GL12.GL_CLAMP_TO_EDGE);
            GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_WRAP_T, GL12.GL_CLAMP_TO_EDGE);
            GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL12.GL_TEXTURE_MAX_LEVEL, 0);
            GL11.glTexImage2D(GL11.GL_TEXTURE_2D, 0, GL11.GL_RGBA8, nw, nh, 0, GL12.GL_BGRA, GL12.GL_UNSIGNED_INT_8_8_8_8_REV, (ByteBuffer) null);
            w = nw; h = nh;
        }
        void upload(BufferedImage i) {
            size(i.getWidth(), i.getHeight());
            int[] d = ((DataBufferInt) i.getRaster().getDataBuffer()).getData();
            if (buf == null || buf.capacity() < d.length) buf = BufferUtils.createIntBuffer(d.length + d.length / 4);
            ((Buffer) buf).clear(); buf.put(d); ((Buffer) buf).flip();
            GL11.glTexSubImage2D(GL11.GL_TEXTURE_2D, 0, 0, 0, w, h, GL12.GL_BGRA, GL12.GL_UNSIGNED_INT_8_8_8_8_REV, buf);
        }
        void free() { if (id != 0) GL11.glDeleteTextures(id); id = w = h = 0; }
    }

    private static IntBuffer buf;
    private static int prog, vbo, vao, uRect, uUv, uCol, uMode, uAdj;
    private static boolean fbo, samplers, core, srgb, ready;
    private static int sw, sh;
    static final Tex accum = new Tex(), copy = new Tex();
    private static boolean accumOk;

    private static int shader(int type, String src) {
        int s = GL20.glCreateShader(type); GL20.glShaderSource(s, src); GL20.glCompileShader(s);
        if (GL20.glGetShaderi(s, GL20.GL_COMPILE_STATUS) == 0) throw new IllegalStateException("Shader: " + GL20.glGetShaderInfoLog(s));
        return s;
    }
    private static void init() {
        GLCapabilities c = GL.getCapabilities();
        fbo = c.OpenGL30; samplers = c.OpenGL33; core = c.OpenGL32; srgb = c.OpenGL30;
        String v = core ? "#version 150\n#define A in\n#define V out\n" : "#version 110\n#define A attribute\n#define V varying\n";
        String f = core ? "#version 150\n#define V in\n#define T texture\nout vec4 o;\n" : "#version 110\n#define V varying\n#define T texture2D\n#define o gl_FragColor\n";
        int vs = shader(GL20.GL_VERTEX_SHADER, v + "A vec2 p; V vec2 t; uniform vec4 rect; uniform vec4 uv;\n"
                + "void main(){ t = mix(uv.xy, uv.zw, p); vec2 q = rect.xy + p * rect.zw; gl_Position = vec4(q.x * 2.0 - 1.0, 1.0 - q.y * 2.0, 0.0, 1.0); }");
        int fs = shader(GL20.GL_FRAGMENT_SHADER, f + "V vec2 t; uniform sampler2D s; uniform vec4 col; uniform float mode; uniform vec3 adj;\n"
                + "void main(){ if (mode < 0.5) { o = T(s, t) * col.a; }\n"
                + " else if (mode < 1.5) { o = vec4(col.rgb * col.a, col.a); }\n"
                + " else if (mode < 2.5) { o = vec4(T(s, t).rgb * col.a, col.a); }\n"
                + " else { vec3 c = T(s, t).rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, adj.x);\n"
                + "   c = (c - 0.5) * adj.y + 0.5; o = vec4(clamp(c * adj.z, 0.0, 1.0), 1.0); } }");
        prog = GL20.glCreateProgram(); GL20.glAttachShader(prog, vs); GL20.glAttachShader(prog, fs);
        GL20.glBindAttribLocation(prog, 0, "p"); GL20.glLinkProgram(prog);
        if (GL20.glGetProgrami(prog, GL20.GL_LINK_STATUS) == 0) throw new IllegalStateException("Link: " + GL20.glGetProgramInfoLog(prog));
        GL20.glDeleteShader(vs); GL20.glDeleteShader(fs);
        uRect = GL20.glGetUniformLocation(prog, "rect"); uUv = GL20.glGetUniformLocation(prog, "uv"); uCol = GL20.glGetUniformLocation(prog, "col");
        uMode = GL20.glGetUniformLocation(prog, "mode"); uAdj = GL20.glGetUniformLocation(prog, "adj");
        vbo = GL15.glGenBuffers(); GL15.glBindBuffer(GL15.GL_ARRAY_BUFFER, vbo);
        GL15.glBufferData(GL15.GL_ARRAY_BUFFER, new float[]{0, 0, 1, 0, 0, 1, 1, 1}, GL15.GL_STATIC_DRAW);
        if (fbo) vao = GL30.glGenVertexArrays();
        ready = true;
    }

    // ---- Zustand sichern ----
    private static final int[] CAPS = {GL11.GL_BLEND, GL11.GL_DEPTH_TEST, GL11.GL_CULL_FACE, GL11.GL_SCISSOR_TEST, GL11.GL_STENCIL_TEST, GL11.GL_COLOR_LOGIC_OP};
    private static final boolean[] caps = new boolean[CAPS.length];
    private static final int[] vp = new int[4], poly = new int[2], mask = new int[4], unpack = new int[4];
    private static final int[] UNPACK = {GL11.GL_UNPACK_ALIGNMENT, GL11.GL_UNPACK_ROW_LENGTH, GL11.GL_UNPACK_SKIP_ROWS, GL11.GL_UNPACK_SKIP_PIXELS};
    private static int sProg, sVao, sVbo, sActive, sTex, sSampler, sDraw, sRead, sPbo, sBs, sBd, sBsa, sBda, sEq, sEqA, attr;
    private static boolean sSrgb;
    private static int gi(int p) { return GL11.glGetInteger(p); }

    static void begin(int w, int h) {
        sw = w; sh = h;
        sProg = gi(GL20.GL_CURRENT_PROGRAM); sVbo = gi(GL15.GL_ARRAY_BUFFER_BINDING); sPbo = gi(GL21.GL_PIXEL_UNPACK_BUFFER_BINDING);
        if (fbo || !ready && GL.getCapabilities().OpenGL30) sVao = gi(GL30.GL_VERTEX_ARRAY_BINDING);
        if (!ready) init();
        if (fbo) { sDraw = gi(GL30.GL_DRAW_FRAMEBUFFER_BINDING); sRead = gi(GL30.GL_READ_FRAMEBUFFER_BINDING); }
        sActive = gi(GL13.GL_ACTIVE_TEXTURE); GL13.glActiveTexture(GL13.GL_TEXTURE0); sTex = gi(GL11.GL_TEXTURE_BINDING_2D);
        if (samplers) { sSampler = gi(GL33.GL_SAMPLER_BINDING); GL33.glBindSampler(0, 0); }
        for (int i = 0; i < CAPS.length; i++) { caps[i] = GL11.glIsEnabled(CAPS[i]); if (caps[i]) GL11.glDisable(CAPS[i]); }
        sBs = gi(GL14.GL_BLEND_SRC_RGB); sBd = gi(GL14.GL_BLEND_DST_RGB); sBsa = gi(GL14.GL_BLEND_SRC_ALPHA); sBda = gi(GL14.GL_BLEND_DST_ALPHA);
        sEq = gi(GL20.GL_BLEND_EQUATION_RGB); sEqA = gi(GL20.GL_BLEND_EQUATION_ALPHA);
        GL11.glGetIntegerv(GL11.GL_VIEWPORT, vp); GL11.glGetIntegerv(GL11.GL_POLYGON_MODE, poly); GL11.glGetIntegerv(GL11.GL_COLOR_WRITEMASK, mask);
        for (int i = 0; i < 4; i++) { unpack[i] = gi(UNPACK[i]); GL11.glPixelStorei(UNPACK[i], i == 0 ? 4 : 0); }
        if (srgb) { sSrgb = GL11.glIsEnabled(GL30.GL_FRAMEBUFFER_SRGB); if (sSrgb) GL11.glDisable(GL30.GL_FRAMEBUFFER_SRGB); }
        if (fbo) { GL30.glBindFramebuffer(GL30.GL_FRAMEBUFFER, 0); GL30.glBindVertexArray(vao); }
        GL15.glBindBuffer(GL21.GL_PIXEL_UNPACK_BUFFER, 0);
        GL11.glViewport(0, 0, w, h); GL11.glPolygonMode(GL11.GL_FRONT_AND_BACK, GL11.GL_FILL); GL11.glColorMask(true, true, true, true);
        GL11.glEnable(GL11.GL_BLEND); GL20.glBlendEquationSeparate(GL14.GL_FUNC_ADD, GL14.GL_FUNC_ADD); GL11.glBlendFunc(GL11.GL_ONE, GL11.GL_ONE_MINUS_SRC_ALPHA);
        GL20.glUseProgram(prog); GL15.glBindBuffer(GL15.GL_ARRAY_BUFFER, vbo);
        attr = vao == 0 ? GL20.glGetVertexAttribi(0, GL20.GL_VERTEX_ATTRIB_ARRAY_ENABLED) : 1;
        GL20.glEnableVertexAttribArray(0); GL20.glVertexAttribPointer(0, 2, GL11.GL_FLOAT, false, 0, 0L);
    }
    static void end() {
        if (attr == 0) GL20.glDisableVertexAttribArray(0);
        GL20.glUseProgram(sProg); if (fbo) GL30.glBindVertexArray(sVao);
        GL15.glBindBuffer(GL15.GL_ARRAY_BUFFER, sVbo); GL15.glBindBuffer(GL21.GL_PIXEL_UNPACK_BUFFER, sPbo);
        GL11.glBindTexture(GL11.GL_TEXTURE_2D, sTex); if (samplers) GL33.glBindSampler(0, sSampler); GL13.glActiveTexture(sActive);
        if (fbo) { GL30.glBindFramebuffer(GL30.GL_DRAW_FRAMEBUFFER, sDraw); GL30.glBindFramebuffer(GL30.GL_READ_FRAMEBUFFER, sRead); }
        for (int i = 0; i < CAPS.length; i++) if (caps[i]) GL11.glEnable(CAPS[i]); else GL11.glDisable(CAPS[i]);
        if (srgb && sSrgb) GL11.glEnable(GL30.GL_FRAMEBUFFER_SRGB);
        GL14.glBlendFuncSeparate(sBs, sBd, sBsa, sBda); GL20.glBlendEquationSeparate(sEq, sEqA);
        for (int i = 0; i < 4; i++) GL11.glPixelStorei(UNPACK[i], unpack[i]);
        GL11.glViewport(vp[0], vp[1], vp[2], vp[3]); GL11.glPolygonMode(GL11.GL_FRONT_AND_BACK, poly[0]);
        GL11.glColorMask(mask[0] != 0, mask[1] != 0, mask[2] != 0, mask[3] != 0);
    }

    // ---- Zeichnen (Pixel, Ursprung oben links) ----
    private static void quad(double x, double y, double w, double h, boolean flip, float mode, int rgb, double al) {
        GL20.glUniform4f(uRect, (float) (x / sw), (float) (y / sh), (float) (w / sw), (float) (h / sh));
        if (flip) GL20.glUniform4f(uUv, 0, 1, 1, 0); else GL20.glUniform4f(uUv, 0, 0, 1, 1);
        GL20.glUniform4f(uCol, (rgb >> 16 & 255) / 255f, (rgb >> 8 & 255) / 255f, (rgb & 255) / 255f, (float) al); GL20.glUniform1f(uMode, mode);
        GL11.glDrawArrays(GL11.GL_TRIANGLE_STRIP, 0, 4);
    }
    static void tex(Tex t, double x, double y, double w, double h, double al) { GL11.glBindTexture(GL11.GL_TEXTURE_2D, t.id); quad(x, y, w, h, false, 0, 0, al); }
    static void solid(double x, double y, double w, double h, int rgb, double al) { quad(x, y, w, h, false, 1, rgb, al); }
    private static void grab(Tex t) { t.size(sw, sh); GL11.glCopyTexSubImage2D(GL11.GL_TEXTURE_2D, 0, 0, 0, 0, 0, sw, sh); }
    static void blur(double strength) {
        if (accumOk && accum.w == sw && accum.h == sh) { GL11.glBindTexture(GL11.GL_TEXTURE_2D, accum.id); quad(0, 0, sw, sh, true, 2, 0, strength); }
        grab(accum); accumOk = true;
    }
    static void blurOff() { accumOk = false; }
    static void adjust(double sat, double con, double bri) {
        grab(copy); GL20.glUniform3f(uAdj, (float) sat, (float) con, (float) bri);
        GL11.glDisable(GL11.GL_BLEND); quad(0, 0, sw, sh, true, 3, 0, 1); GL11.glEnable(GL11.GL_BLEND);
    }
}
