$\dfrac{dy}{dx} = \dfrac{\frac{dy}{dt}}{\frac{dx}{dt}} = \dfrac{\sin t + \cos t}{\cos t - \sin t}$（4 分）

$\dfrac{d^2 y}{dx^2} = \dfrac{d}{dx}\left(\dfrac{dy}{dx}\right) = \dfrac{d}{dt}\left(\dfrac{\sin t + \cos t}{\cos t - \sin t}\right) \cdot \dfrac{dt}{dx}$（6 分）

$= \dfrac{(\sin t - \cos t)^2 + (\sin t + \cos t)^2}{(\cos t - \sin t)^2} \cdot \dfrac{1}{e^t(\cos t - \sin t)} = \dfrac{2}{e^t(\cos t - \sin t)^3}$（7 分）

4. 解：原式 $= \dfrac{1}{2}\displaystyle\int \dfrac{(\cos x + \sin x) + (\cos x - \sin x)}{\sin x + \cos x}\,dx$（3 分）

$= \displaystyle\int dx + \int \dfrac{d(\sin x + \cos x)}{\sin x + \cos x}$（5 分）

$= x + \ln|\sin x + \cos x| + C$（7 分，注：原档此处漏写系数 $\dfrac{1}{2}$，正确应为 $\dfrac{1}{2}x + \dfrac{1}{2}\ln|\sin x + \cos x| + C$）

5. 解：原式 $= \displaystyle\lim_{x \to 0} \dfrac{e^{-x^2}\int_0^{x^2} (1 + t^2)e^{t^2}\,dt}{x^2}$（2 分）

$= \displaystyle\lim_{x \to 0} \dfrac{\int_0^{x^2} (1 + t^2)e^{t^2}\,dt}{x^2}$（4 分）

$= \displaystyle\lim_{x \to 0} \dfrac{(1 + x^4)e^{x^4} \cdot 2x}{2x}$（6 分）

$= \displaystyle\lim_{x \to 0} (1 + x^4)e^{x^4} = 1$（7 分）

6. 解：设切点为 $\left(x_0, \dfrac{1}{x_0^2}\right)$，$y' = -\dfrac{2}{x^3}$，所以切线方程为（1 分）

$y - \dfrac{1}{x_0^2} = -\dfrac{2}{x_0^3}(x - x_0)$（4 分）

因 $\left(\dfrac{3}{2}, 0\right)$ 过切线，所以

$0 - \dfrac{1}{x_0^2} = -\dfrac{2}{x_0^3}\left(\dfrac{3}{2} - x_0\right)$（6 分）
