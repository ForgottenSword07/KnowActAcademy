$\displaystyle\int_{-\frac{\pi}{2}}^{\frac{\pi}{2}} f(x)\sin^2 x\,dx + \int_{-\frac{\pi}{2}}^{\frac{\pi}{2}} f(-x)\sin^2 x\,dx = \int_{-\frac{\pi}{2}}^{\frac{\pi}{2}} \sin^4 x\,dx = 2\int_0^{\frac{\pi}{2}} \sin^4 x\,dx = 2I_4 \qquad (*)$（3 分）

又 $\displaystyle\int_{-\frac{\pi}{2}}^{\frac{\pi}{2}} f(-x)\sin^2 x\,dx \xlongequal{\text{令 } t=-x} \int_{\frac{\pi}{2}}^{-\frac{\pi}{2}} f(t)\sin^2(-t)(-dt) = \int_{-\frac{\pi}{2}}^{\frac{\pi}{2}} f(t)\sin^2 t\,dt$（5 分）

由 $(*)$ 得：$I = \displaystyle\int_{-\frac{\pi}{2}}^{\frac{\pi}{2}} f(x)\sin^2 x\,dx = \dfrac{1}{2} \times 2I_4 = \dfrac{1}{2} \times 2 \times \dfrac{3}{4} \times \dfrac{1}{2} \times \dfrac{\pi}{2} = \dfrac{3\pi}{16}$。（8 分）

7. 解：由 $\displaystyle\lim_{x \to 0} \dfrac{f(x)}{x} = A$ 知：$f(0) = 0$。

令 $u = tx$，则 $\begin{cases} t: 0 \to 1 \\ u: 0 \to x \end{cases}$，$du = x\,dt \Rightarrow dt = \dfrac{du}{x}$。

于是 $F(x) = \displaystyle\int_0^1 f(tx)\,dt \Rightarrow \int_0^x f(u)\dfrac{du}{x} = \dfrac{1}{x}\int_0^x f(u)\,du\ (x \ne 0)$。

可见：$F(x) = \begin{cases} \dfrac{1}{x}\displaystyle\int_0^x f(u)\,du, & x \ne 0 \\ 0, & x = 0 \end{cases}$（4 分）

当 $x \ne 0$ 时，$F'(x) = -\dfrac{1}{x^2}\displaystyle\int_0^x f(u)\,du + \dfrac{1}{x}f(x) = \dfrac{x f(x) - \int_0^x f(u)\,du}{x^2}$；（6 分）

当 $x = 0$ 时，$F'(0) = \displaystyle\lim_{\Delta x \to 0} \dfrac{F(\Delta x) - F(0)}{\Delta x} = \lim_{\Delta x \to 0} \dfrac{\frac{1}{\Delta x}\int_0^{\Delta x} f(u)\,du - 0}{\Delta x} = \lim_{\Delta x \to 0} \dfrac{\int_0^{\Delta x} f(u)\,du}{(\Delta x)^2} = \lim_{\Delta x \to 0} \dfrac{f(\Delta x)}{2\Delta x} = \dfrac{1}{2}A$，

所以：$F'(x) = \begin{cases} \dfrac{x f(x) - \int_0^x f(u)\,du}{x^2}, & x \ne 0 \\ \dfrac{A}{2}, & x = 0 \end{cases}$。（8 分）
