2. 试举出微积分在数学以外的学科的应用例子。

---

## 三、用你熟悉的方法求下列极限（从下面 7 道题中任意选 5 题）

1. $\lim_{x \to -\infty} \left(\sqrt{x^2 + x + 1} - \sqrt{x^2 - x + 1}\right)$（4 分）

   解：$\lim_{x \to -\infty} \left(\sqrt{x^2 + x + 1} - \sqrt{x^2 - x + 1}\right) = \lim_{x \to -\infty} \dfrac{\sqrt{x^2 + x + 1} + \sqrt{x^2 - x + 1}}{2x} = 1$。（原卷参考答案如此，实际应为 $-1$。）

2. $\lim_{n \to \infty} \dfrac{1}{n} \left(\sin \dfrac{\pi}{n} + \sin \dfrac{2\pi}{n} + \cdots + \sin \dfrac{(n - 1)\pi}{n}\right)$（4 分）

3. $\lim_{x \to +\infty} x \left(e - \left(1 + \dfrac{1}{x}\right)^x\right)$（4 分）

4. $\lim_{x \to 0} \dfrac{\ln(1 + x^4) + \cos x - e^{-\frac{x^2}{2}}}{\sin^4 x}$（4 分）

   解：$\lim_{x \to 0} \dfrac{1 - \frac{x^2}{2} + \frac{x^4}{24} + o(x^4) - \left(1 - \frac{x^2}{2} + \frac{x^4}{8} + o(x^4)\right)}{\sin^4 x} = \lim_{x \to 0} \dfrac{-\frac{1}{12}x^4 + o(x^4)}{x^4} \cdot \dfrac{x^4}{\sin^4 x} = -\dfrac{1}{12}$。（原卷省略了 $\ln(1 + x^4) \sim x^4$ 项。）

5. $\lim_{x \to 0} \left(\dfrac{1}{x} - \dfrac{1}{\sin x}\right)$（4 分）

6. $\lim_{n \to \infty} \sum_{k=1}^n \dfrac{1}{\sqrt[4]{n^4 + kn}}$（4 分）
