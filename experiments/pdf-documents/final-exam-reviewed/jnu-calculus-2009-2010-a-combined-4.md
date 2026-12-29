2. $\lim_{x \to \infty} x\left[\left(1 + \dfrac{1}{x}\right)^x - e\right]$

   解：令 $t = \dfrac{1}{x}$，则

   $\lim_{x \to \infty} x\left[\left(1 + \dfrac{1}{x}\right)^x - e\right] = \lim_{t \to 0} \dfrac{(1 + t)^{\frac{1}{t}} - e}{t} = \lim_{t \to 0} (1 + t)^{\frac{1}{t}} \dfrac{\frac{t}{1 + t} - \ln(1 + t)}{t^2}$

   $= e \lim_{t \to 0} \dfrac{\frac{1}{(1 + t)^2} - \frac{1}{1 + t}}{2t} = e \lim_{t \to 0} \dfrac{-1}{2(1 + t)^2} = -\dfrac{1}{2}e$.

3. $\lim_{n \to \infty} n^2 \left(\arctan \dfrac{a}{n} - \arctan \dfrac{a}{n + 1}\right)\ (a \ne 0)$

   解：由 Lagrange 中值定理可知，存在 $\xi$ 介于 $\dfrac{a}{n}$ 与 $\dfrac{a}{n + 1}$ 之间，使得

   $\arctan \dfrac{a}{n} - \arctan \dfrac{a}{n + 1} = \dfrac{1}{1 + \xi^2} \left(\dfrac{a}{n} - \dfrac{a}{n + 1}\right) = \dfrac{1}{1 + \xi^2} \dfrac{a}{n(n + 1)}$，

   当 $n \to \infty$ 时，$\xi \to 0$，故 $\lim_{n \to \infty} n^2 \left(\arctan \dfrac{a}{n} - \arctan \dfrac{a}{n + 1}\right) = \lim_{n \to \infty} \dfrac{1}{1 + \xi^2} \dfrac{an^2}{n(n + 1)} = a$.

4. $\lim_{n \to \infty} \sum_{k=1}^n \dfrac{\sin \frac{k}{n}\pi}{n + \frac{k}{n}}$

   解：由于 $\dfrac{1}{n + 1} \sum_{k=1}^n \sin \dfrac{k}{n}\pi \le \sum_{k=1}^n \dfrac{\sin \frac{k}{n}\pi}{n + \frac{k}{n}} \le \dfrac{1}{n} \sum_{k=1}^n \sin \dfrac{k}{n}\pi$，

   $\lim_{n \to \infty} \dfrac{1}{n} \sum_{k=1}^n \sin \dfrac{k}{n}\pi = \int_0^1 \sin \pi x \, dx = -\left.\dfrac{\cos \pi x}{\pi}\right|_0^1 = \dfrac{2}{\pi}$，

   $\lim_{n \to \infty} \dfrac{1}{n + 1} \sum_{k=1}^n \sin \dfrac{k}{n}\pi = \lim_{n \to \infty} \dfrac{n}{n + 1} \cdot \dfrac{1}{n} \sum_{k=1}^n \sin \dfrac{k}{n}\pi = \dfrac{2}{\pi}$.
