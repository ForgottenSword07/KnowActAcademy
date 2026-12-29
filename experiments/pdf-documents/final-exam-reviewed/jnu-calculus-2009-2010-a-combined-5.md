   由夹逼定理可知 $\lim_{n \to \infty} \sum_{k=1}^n \dfrac{\sin \frac{k}{n}\pi}{n + \frac{k}{n}} = \dfrac{2}{\pi}$.

5. $\lim_{x \to 0} (1 + e^x \sin^2 x)^{\frac{1}{\sqrt{1 + x^2} - 1}}$

   解：由于 $\sqrt{1 + x^2} - 1 \sim \dfrac{1}{2}x^2\ (x \to 0)$，

   $\lim_{x \to 0} (1 + e^x \sin^2 x)^{\frac{1}{e^x \sin^2 x} \cdot \frac{e^x \sin^2 x}{\sqrt{1 + x^2} - 1}} = e^{\lim_{x \to 0} \frac{e^x \sin^2 x}{\sqrt{1 + x^2} - 1}} = e^{\lim_{x \to 0} \frac{e^x \sin^2 x}{\frac{1}{2}x^2}} = e^2$.

6. $\int \dfrac{\arctan e^x}{e^x} \, dx$

   解：$\int \dfrac{\arctan e^x}{e^x} \, dx = -e^{-x} \arctan e^x + \int e^{-x} \dfrac{e^x}{1 + e^{2x}} \, dx$

   $= -e^{-x} \arctan e^x + \int \left(1 - \dfrac{e^{2x}}{1 + e^{2x}}\right) dx = -e^{-x} \arctan e^x + x - \dfrac{1}{2}\ln(1 + e^{2x}) + C$.

7. $\int \dfrac{2^x 3^x}{9^x + 4^x} \, dx$

   解：$\int \dfrac{2^x 3^x}{9^x + 4^x} \, dx = \int \dfrac{\left(\frac{2}{3}\right)^x}{1 + \left(\frac{2}{3}\right)^{2x}} \, dx = \dfrac{1}{\ln 2 - \ln 3} \arctan\left(\dfrac{2}{3}\right)^x + C$.
