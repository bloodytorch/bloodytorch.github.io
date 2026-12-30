# bloodytorch.github.io

The website of bloodytorch, a PyTorch-style library in pure Blood: https://bloodytorch.github.io/

Plain HTML, CSS and JavaScript, with nothing to build. A push to `main` publishes it. To see it locally:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Browsers keep files for 10 minutes. After changing `main.js` or `style.css`, change its `?v=` in
`index.html` to the first 8 characters of `sha1sum` of the file, so that a new page never runs with an old script.
