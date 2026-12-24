import { Component } from "react";

// Если 3D-модель не загрузилась (например, пропал интернет), React по умолчанию убирает всю страницу.
// Этот компонент ловит ошибку и прячет только 3D, а под ним остаётся обычная картинка.
// React умеет ловить такие ошибки только в компоненте-классе, поэтому здесь class, а не function.
export default class Safe3D extends Component {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  render() {
    return this.state.broken ? null : this.props.children;
  }
}
