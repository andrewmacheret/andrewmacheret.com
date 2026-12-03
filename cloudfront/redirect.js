// CloudFront Function on distribution E3GM861BKPK1L2 (viewer request)
// Gives every page one URL so Google doesn't index copies of it:
// - www.andrewmacheret.com goes to andrewmacheret.com
// - a folder with a trailing slash, like /projects/cube/, goes to /projects/cube
// Both are permanent 301s that keep the query string.
// A folder without the slash is served from its index.html here, because S3 would send it
// to the slash version with a temporary 302. Pages have a <base href> with the slash,
// added by each project's deploy, so their relative URLs still point inside the folder.
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  // the last part of the path has no file extension, so it's a folder
  var folder = uri !== '/' && !/\.[^/]*$/.test(uri);
  var path = folder ? uri.replace(/\/+$/, '') : uri;

  if (request.headers.host.value === 'www.andrewmacheret.com' || path !== uri) {
    var query = queryString(request.querystring);
    return {
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: { location: { value: 'https://andrewmacheret.com' + path + (query ? '?' + query : '') } },
    };
  }
  if (folder) {
    request.uri = uri + '/index.html';
  }
  return request;
}

// The values are still URL-encoded, so they go back in as they are
function queryString(querystring) {
  var parts = [];
  for (var name in querystring) {
    var values = querystring[name].multiValue || [querystring[name]];
    for (var i = 0; i < values.length; i++) {
      parts.push(values[i].value === '' ? name : name + '=' + values[i].value);
    }
  }
  return parts.join('&');
}
