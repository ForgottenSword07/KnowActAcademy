$= e^{\lim_{t \to 0} \frac{-\sin t}{2t\cos t}} = e^{-\frac{1}{2}}$（6 分）

2. 解：$\dfrac{dy}{dx} = \dfrac{d(t - \arctan t)}{d[\ln(1 + t^2)]} = \dfrac{1 - \frac{1}{1 + t^2}}{\frac{2t}{1 + t^2}} = \dfrac{t}{2}$，（3 分）

$\dfrac{d^2 y}{dx^2} = \dfrac{d\left(\frac{dy}{dx}\right)}{dx} = \dfrac{d\left(\frac{t}{2}\right)}{dt} \cdot \dfrac{1}{\frac{dx}{dt}} = \dfrac{1}{2} \cdot \dfrac{1}{\frac{2t}{1 + t^2}} = \dfrac{1 + t^2}{4t}$。（6 分）

3. 解：原式 $= -\displaystyle\int x\,d\left(\dfrac{1}{e^x + 1}\right)$（2 分）

$= -\dfrac{x}{e^x + 1} + \displaystyle\int \dfrac{1}{e^x + 1}\,dx = -\dfrac{x}{e^x + 1} + \int \left(\dfrac{1}{e^x} - \dfrac{1}{e^x + 1}\right)de^x$

$= -\dfrac{x}{e^x + 1} + \ln\dfrac{e^x}{e^x + 1} + C$（6 分）

4. 解：令 $\sqrt{x} = t\,(t \ge 0)$，则 $x = t^2$，$dx = 2t\,dt$（2 分）

$\displaystyle\int_0^4 \dfrac{\sqrt{x}}{1 + \sqrt{x}}\,dx = \int_0^2 \dfrac{t}{1 + t} \cdot 2t\,dt = 2\int_0^2 \dfrac{t^2}{1 + t}\,dt = 2\int_0^2 \left(t - 1 + \dfrac{1}{t + 1}\right)dt$

$= 2\left[\dfrac{t^2}{2} - t + \ln|1 + t|\right]_0^2 = 2\ln 3$（6 分）

5. 解：$\because f'(1) = \left. n x^{n-1} \right|_{x=1} = n$，所以 $f(x)$ 在点 $(1, 1)$ 处的切线方程为：

$y = n(x - 1) + 1 \qquad (*)$（2 分）

由题意知切线 $(*)$ 与 $x$ 轴的交点为 $(x_n, 0)$，即 $0 = n(x_n - 1) + 1 \Rightarrow x_n = 1 - \dfrac{1}{n}$（5 分）

从而可得：$\displaystyle\lim_{n \to \infty} (x_n)^n = \lim_{n \to \infty} \left(1 - \dfrac{1}{n}\right)^n = e^{-1}$。（6 分）

6. 解：方程两端同乘 $\sin^2 x$ 并从 $-\dfrac{\pi}{2}$ 积分到 $\dfrac{\pi}{2}$，得：
